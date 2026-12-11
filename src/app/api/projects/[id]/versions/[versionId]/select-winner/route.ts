import { type NextRequest, NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { broadcastReviewEvent } from "@/lib/supabase/broadcast";
import { handleApiError, requireOwnerProject } from "@/lib/supabase/http";
import { isUuid } from "@/lib/upload/design-upload";

/**
 * Selects (or clears) the winning concept frame on a `concept_vote` version.
 * Owner only. Rejects archived projects and already-approved versions.
 */
export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string; versionId: string }> }
) {
  try {
    const { id: projectId, versionId } = await context.params;
    const check = await requireOwnerProject(projectId, "designer");
    if ("response" in check) return check.response;

    if (check.project.archived_at) {
      return NextResponse.json({ error: "Proyek ini sudah diarsip." }, { status: 409 });
    }

    const body = await req.json().catch(() => null);
    const frameId = body?.frameId;
    if (!isUuid(frameId)) {
      return NextResponse.json({ error: "Frame pemenang tidak valid." }, { status: 400 });
    }

    const admin = createAdminSupabaseClient();
    const { data: version } = await admin
      .from("design_versions")
      .select("id, label, status, version_mode")
      .eq("id", versionId)
      .eq("project_id", projectId)
      .maybeSingle();
    if (!version) {
      return NextResponse.json({ error: "Versi tidak ditemukan." }, { status: 404 });
    }
    if (version.status === "approved") {
      return NextResponse.json({ error: "Versi sudah di-ACC." }, { status: 409 });
    }

    const { data: frame } = await admin
      .from("design_frames")
      .select("id, title")
      .eq("id", frameId)
      .eq("version_id", versionId)
      .eq("project_id", projectId)
      .maybeSingle();
    if (!frame) {
      return NextResponse.json({ error: "Frame tidak ditemukan di versi ini." }, { status: 404 });
    }

    const { data: updated, error: upErr } = await admin
      .from("design_versions")
      .update({ winning_frame_id: frameId })
      .eq("id", versionId)
      .eq("project_id", projectId)
      .select("*")
      .single();
    if (upErr) throw upErr;

    await admin.from("project_activity").insert({
      project_id: projectId,
      actor_name: check.owner.studioName || check.owner.email || "Desainer",
      action_type: "concept_winner_selected",
      metadata: { versionLabel: version.label, frameId, frameTitle: frame.title },
    });

    await broadcastReviewEvent(check.project.share_token, "version_updated", {
      version: updated,
    });

    return NextResponse.json({ version: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
