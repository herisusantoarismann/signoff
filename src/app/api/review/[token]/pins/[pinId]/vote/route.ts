import { type NextRequest, NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { broadcastReviewEvent } from "@/lib/supabase/broadcast";
import { assertCanTogglePinVote } from "@/lib/future/revision-policy";
import { handleApiError } from "@/lib/supabase/http";
import { requireReviewContext } from "@/lib/supabase/review-http";
import { isUuid } from "@/lib/upload/design-upload";
import type { DesignVersionRecord } from "@/lib/domain/types";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ token: string; pinId: string }> }
) {
  try {
    const { token, pinId } = await context.params;
    const ctx = await requireReviewContext(token);
    if ("response" in ctx) return ctx.response;

    if (!isUuid(pinId)) {
      return NextResponse.json({ error: "ID pin tidak valid." }, { status: 400 });
    }

    const voterKey =
      ctx.actor.role === "owner"
        ? `owner:${ctx.actor.ownerId ?? "owner"}`
        : `guest:${ctx.actor.guestId ?? ctx.actor.name}`;

    const admin = createAdminSupabaseClient();
    const { data: pin } = await admin
      .from("pins")
      .select("id, frame_id, project_id, submitted_at")
      .eq("id", pinId)
      .eq("project_id", ctx.project.id)
      .maybeSingle();

    if (!pin) {
      return NextResponse.json({ error: "Pin tidak ditemukan." }, { status: 404 });
    }

    const { data: frame } = await admin
      .from("design_frames")
      .select("version_id")
      .eq("id", pin.frame_id)
      .single();
    const { data: version } = await admin
      .from("design_versions")
      .select("*")
      .eq("id", frame?.version_id)
      .single();

    assertCanTogglePinVote({
      project: ctx.project,
      version: version as DesignVersionRecord,
      pin,
    });

    const { data: existingVote } = await admin
      .from("pin_votes")
      .select("id")
      .eq("pin_id", pinId)
      .eq("voter_key", voterKey)
      .maybeSingle();

    let viewerHasVoted = false;
    if (existingVote) {
      const { error: delErr } = await admin.from("pin_votes").delete().eq("id", existingVote.id);
      if (delErr) throw delErr;
      viewerHasVoted = false;
    } else {
      const { error: insErr } = await admin.from("pin_votes").insert({
        pin_id: pinId,
        project_id: ctx.project.id,
        voter_key: voterKey,
        voter_name: ctx.actor.name,
      });
      if (insErr) throw insErr;
      viewerHasVoted = true;
    }

    const { count } = await admin
      .from("pin_votes")
      .select("id", { count: "exact", head: true })
      .eq("pin_id", pinId);

    const voteCount = count ?? (viewerHasVoted ? 1 : 0);

    await broadcastReviewEvent(ctx.project.share_token, "pin_updated", {
      pinId,
      vote_count: voteCount,
    });

    return NextResponse.json({
      pinId,
      vote_count: voteCount,
      viewer_has_voted: viewerHasVoted,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
