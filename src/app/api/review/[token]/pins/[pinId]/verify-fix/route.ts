import { type NextRequest, NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { broadcastReviewEvent } from "@/lib/supabase/broadcast";
import { assertCanVerifyPinFix } from "@/lib/future/revision-policy";
import { handleApiError } from "@/lib/supabase/http";
import { requireReviewContext } from "@/lib/supabase/review-http";
import { cleanCommentBody } from "@/lib/security/input-limits";
import { isUuid } from "@/lib/upload/design-upload";
import type { PinCommentRecord } from "@/lib/domain/types";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ token: string; pinId: string }> }
) {
  try {
    const { token, pinId } = await context.params;
    const ctx = await requireReviewContext(token);
    if ("response" in ctx) return ctx.response;

    if (!isUuid(pinId)) {
      return NextResponse.json({ error: "ID pin tidak valid." }, { status: 400 });
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "Payload JSON tidak valid." }, { status: 400 });
    }

    const decision = body.decision;
    if (decision !== "confirmed" && decision !== "rejected") {
      return NextResponse.json(
        { error: "Keputusan harus 'confirmed' atau 'rejected'." },
        { status: 400 }
      );
    }

    const rawComment = typeof body.comment === "string" ? body.comment.trim() : "";
    const optionalComment =
      decision === "rejected" && rawComment.length > 0 ? cleanCommentBody(rawComment) : null;

    const admin = createAdminSupabaseClient();
    const { data: pin } = await admin
      .from("pins")
      .select("*")
      .eq("id", pinId)
      .eq("project_id", ctx.project.id)
      .maybeSingle();

    if (!pin) {
      return NextResponse.json({ error: "Pin tidak ditemukan." }, { status: 404 });
    }

    assertCanVerifyPinFix({
      project: ctx.project,
      pin,
      actorRole: ctx.actor.role,
    });

    const now = new Date().toISOString();
    const updatePayload =
      decision === "confirmed"
        ? { client_verified_at: now, client_verified_by_name: ctx.actor.name }
        : { status: "open", client_verified_at: null, client_verified_by_name: null };

    const { data: updated, error: updErr } = await admin
      .from("pins")
      .update(updatePayload)
      .eq("id", pinId)
      .select("*")
      .single();

    if (updErr) throw updErr;

    if (optionalComment) {
      const { data: insertedComment, error: commErr } = await admin
        .from("pin_comments")
        .insert({
          pin_id: pinId,
          project_id: ctx.project.id,
          author_name: ctx.actor.name,
          author_role: "client",
          author_session_id: ctx.actor.guestId ?? null,
          body: optionalComment,
        })
        .select("*")
        .single();
      if (commErr) throw commErr;

      await broadcastReviewEvent(ctx.project.share_token, "comment_created", {
        comment: insertedComment,
      });
    }

    const { data: comments } = await admin
      .from("pin_comments")
      .select("*")
      .eq("pin_id", pinId)
      .order("created_at", { ascending: true });

    const fullPin = { ...updated, comments: (comments ?? []) as PinCommentRecord[] };

    await admin.from("project_activity").insert({
      project_id: ctx.project.id,
      actor_name: ctx.actor.name,
      action_type: decision === "confirmed" ? "fix_confirmed" : "fix_rejected",
      metadata: { pinNumber: updated.pin_number },
    });

    await broadcastReviewEvent(ctx.project.share_token, "pin_updated", { pin: fullPin });

    return NextResponse.json({ pin: fullPin });
  } catch (err) {
    return handleApiError(err);
  }
}
