import { type NextRequest, NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { broadcastReviewEvent } from "@/lib/supabase/broadcast";
import { handleApiError } from "@/lib/supabase/http";
import { requireReviewContext } from "@/lib/supabase/review-http";
import { assertCanVoteConcept } from "@/lib/future/revision-policy";
import { isUuid } from "@/lib/upload/design-upload";
import type { ConceptVoteSummary, DesignVersionRecord } from "@/lib/domain/types";

/**
 * Toggles or switches the caller's A/B Concept Vote on a `concept_vote` version.
 * One active vote per actor per version (owner or guest).
 */
export async function POST(
  req: NextRequest,
  context: { params: Promise<{ token: string; versionId: string }> }
) {
  try {
    const { token, versionId } = await context.params;
    const ctx = await requireReviewContext(token);
    if ("response" in ctx) return ctx.response;

    const body = await req.json().catch(() => null);
    const frameId = body?.frameId;
    if (!isUuid(frameId)) {
      return NextResponse.json({ error: "Frame konsep tidak valid." }, { status: 400 });
    }

    const admin = createAdminSupabaseClient();
    const { data: version } = await admin
      .from("design_versions")
      .select("id, project_id, label, status, version_mode")
      .eq("id", versionId)
      .eq("project_id", ctx.project.id)
      .maybeSingle();
    if (!version) {
      return NextResponse.json({ error: "Versi tidak ditemukan." }, { status: 404 });
    }

    assertCanVoteConcept({
      project: ctx.project,
      version: version as Pick<DesignVersionRecord, "status" | "label" | "version_mode">,
    });

    const { data: frame } = await admin
      .from("design_frames")
      .select("id, title")
      .eq("id", frameId)
      .eq("version_id", versionId)
      .eq("project_id", ctx.project.id)
      .maybeSingle();
    if (!frame) {
      return NextResponse.json({ error: "Frame tidak ditemukan di versi ini." }, { status: 404 });
    }

    const voterKey =
      ctx.actor.role === "owner"
        ? `owner:${ctx.actor.ownerId ?? "owner"}`
        : `guest:${ctx.actor.guestId ?? ctx.actor.name}`;

    const { data: existing } = await admin
      .from("concept_votes")
      .select("id, frame_id")
      .eq("version_id", versionId)
      .eq("voter_key", voterKey)
      .maybeSingle();

    if (existing?.frame_id === frameId) {
      await admin.from("concept_votes").delete().eq("id", existing.id);
    } else {
      if (existing) {
        await admin.from("concept_votes").delete().eq("id", existing.id);
      }
      const { error: insErr } = await admin.from("concept_votes").insert({
        version_id: versionId,
        frame_id: frameId,
        project_id: ctx.project.id,
        voter_key: voterKey,
        voter_name: ctx.actor.name,
      });
      if (insErr) throw insErr;

      await admin.from("project_activity").insert({
        project_id: ctx.project.id,
        actor_name: ctx.actor.name,
        action_type: "concept_voted",
        metadata: { versionLabel: version.label, frameId, frameTitle: frame.title },
      });
    }

    const { data: allVotes } = await admin
      .from("concept_votes")
      .select("frame_id, voter_key")
      .eq("version_id", versionId);

    const counts = new Map<string, number>();
    let viewerVotedFrame: string | null = null;
    for (const v of (allVotes ?? []) as { frame_id: string; voter_key: string }[]) {
      counts.set(v.frame_id, (counts.get(v.frame_id) ?? 0) + 1);
      if (v.voter_key === voterKey) viewerVotedFrame = v.frame_id;
    }
    const conceptVotes: ConceptVoteSummary[] = Array.from(counts.entries()).map(([fId, count]) => ({
      frame_id: fId,
      count,
      viewer_voted: viewerVotedFrame === fId,
    }));

    await broadcastReviewEvent(ctx.project.share_token, "version_updated", {
      versionId,
      conceptVotes,
    });

    return NextResponse.json({ conceptVotes });
  } catch (err) {
    return handleApiError(err);
  }
}
