import { type NextRequest, NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { broadcastReviewEvent } from "@/lib/supabase/broadcast";
import { enqueueOrDispatchNotification } from "@/lib/notifications/dispatch";
import { PolicyError, assertCanCreatePin } from "@/lib/future/revision-policy";
import { handleApiError } from "@/lib/supabase/http";
import { requireReviewContext } from "@/lib/supabase/review-http";
import type { DesignVersionRecord, PinCommentRecord } from "@/lib/domain/types";

export async function POST(_req: NextRequest, context: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await context.params;
    const ctx = await requireReviewContext(token);
    if ("response" in ctx) return ctx.response;

    if (ctx.actor.role !== "client" || !ctx.actor.guestId) {
      return NextResponse.json(
        { error: "Hanya klien yang memiliki draft feedback." },
        { status: 403 }
      );
    }

    const admin = createAdminSupabaseClient();
    const { data: drafts } = await admin
      .from("pins")
      .select("*, design_frames!inner(version_id)")
      .eq("project_id", ctx.project.id)
      .eq("author_session_id", ctx.actor.guestId)
      .is("submitted_at", null);

    if (!drafts || drafts.length === 0) {
      return NextResponse.json({ submittedCount: 0, byVersion: {} });
    }

    const versionIds = Array.from(
      new Set(drafts.map((d) => (d.design_frames as { version_id: string }).version_id))
    );
    const { data: versions } = await admin.from("design_versions").select("*").in("id", versionIds);

    const versionMap = new Map(((versions ?? []) as DesignVersionRecord[]).map((v) => [v.id, v]));

    const versionIdOf = (d: (typeof drafts)[number]) =>
      (d.design_frames as { version_id: string }).version_id;

    // Drafts on a version that got approved meanwhile can never be submitted. Skip and report
    // them instead of failing the whole batch (otherwise one stale draft blocks all others).
    // An archived project still blocks everything (assertCanCreatePin throws).
    const sendable: typeof drafts = [];
    const skippedByVersion: Record<string, number> = {};
    let quotaError: PolicyError | null = null;
    for (const d of drafts) {
      const v = versionMap.get(versionIdOf(d));
      if (!v) continue;
      try {
        assertCanCreatePin({ project: ctx.project, version: v, actorRole: "client" });
        sendable.push(d);
      } catch (err) {
        if (ctx.project.archived_at) throw err;
        if (err instanceof PolicyError && err.code === "REVISION_QUOTA_EXCEEDED") {
          quotaError = err;
        }
        skippedByVersion[v.label] = (skippedByVersion[v.label] ?? 0) + 1;
      }
    }

    if (sendable.length === 0) {
      if (quotaError && Object.keys(skippedByVersion).length > 0) {
        throw quotaError;
      }
      return NextResponse.json({ submittedCount: 0, byVersion: {}, skippedByVersion });
    }

    const draftIds = sendable.map((d) => d.id);
    const now = new Date().toISOString();

    // Only rows still unsent are flipped, so a double submit sends each pin once.
    const { data: flipped, error: updErr } = await admin
      .from("pins")
      .update({ submitted_at: now })
      .in("id", draftIds)
      .is("submitted_at", null)
      .select("id");
    if (updErr) throw updErr;
    const flippedIds = new Set(((flipped ?? []) as { id: string }[]).map((r) => r.id));
    const submittedIds = draftIds.filter((id) => flippedIds.has(id));
    if (submittedIds.length === 0) {
      return NextResponse.json({ submittedCount: 0, byVersion: {}, skippedByVersion });
    }

    const [{ data: updatedPins }, { data: comments }] = await Promise.all([
      admin.from("pins").select("*").in("id", submittedIds),
      admin.from("pin_comments").select("*").in("pin_id", submittedIds),
    ]);

    const byVersion: Record<string, number> = {};
    for (const d of sendable) {
      if (!flippedIds.has(d.id)) continue;
      const lbl = versionMap.get(versionIdOf(d))?.label ?? "v1";
      byVersion[lbl] = (byVersion[lbl] ?? 0) + 1;
    }

    await admin.from("project_activity").insert({
      project_id: ctx.project.id,
      actor_name: ctx.actor.name,
      action_type: "feedback_submitted",
      metadata: { count: submittedIds.length, byVersion },
    });

    for (const p of updatedPins ?? []) {
      const pinComments = ((comments ?? []) as PinCommentRecord[]).filter((c) => c.pin_id === p.id);
      await broadcastReviewEvent(ctx.project.share_token, "pin_created", {
        pin: { ...p, comments: pinComments },
      });
    }

    const admin2 = createAdminSupabaseClient();
    void admin2;
    void enqueueOrDispatchNotification({
      projectId: ctx.project.id,
      recipientKind: "owner",
      eventType: "feedback_submitted",
      title: `Feedback baru di ${ctx.project.title}`,
      body: `${ctx.actor.name} mengirim ${submittedIds.length} pin revisi.`,
      targetPath: `/projects/${ctx.project.id}`,
    }).catch(() => undefined);

    return NextResponse.json({
      submittedCount: submittedIds.length,
      byVersion,
      skippedByVersion,
      submittedAt: now,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
