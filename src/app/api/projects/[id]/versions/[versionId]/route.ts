import { type NextRequest, NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { handleApiError, requireOwnerProject } from "@/lib/supabase/http";
import { broadcastReviewEvent } from "@/lib/supabase/broadcast";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string; versionId: string }> }
) {
  try {
    const { id: projectId, versionId } = await context.params;
    const check = await requireOwnerProject(projectId, "designer");
    if ("response" in check) return check.response;

    if (check.project.archived_at) {
      return NextResponse.json(
        { error: "Proyek sedang diarsip (read-only). Kembalikan dulu untuk mengubah versi." },
        { status: 409 }
      );
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "Payload JSON tidak valid." }, { status: 400 });
    }

    const updates: Record<string, unknown> = {};
    if (body.status !== undefined) {
      if (body.status !== "in_review" && body.status !== "changes_requested") {
        return NextResponse.json({ error: "Status versi tidak valid." }, { status: 400 });
      }
      updates.status = body.status;
    }
    if (body.notes !== undefined) {
      if (typeof body.notes !== "string") {
        return NextResponse.json({ error: "Catatan rilis harus berupa teks." }, { status: 400 });
      }
      const trimmedNotes = body.notes.trim();
      if (trimmedNotes.length > 5000) {
        return NextResponse.json(
          { error: "Catatan rilis maksimal 5000 karakter." },
          { status: 400 }
        );
      }
      updates.notes = trimmedNotes;
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json({ error: "Tidak ada perubahan yang dikirim." }, { status: 400 });
    }

    const admin = createAdminSupabaseClient();
    const { data: version } = await admin
      .from("design_versions")
      .select("*")
      .eq("id", versionId)
      .eq("project_id", projectId)
      .maybeSingle();

    if (!version) {
      return NextResponse.json({ error: "Versi tidak ditemukan." }, { status: 404 });
    }
    if (version.status === "approved") {
      return NextResponse.json(
        { error: "Versi yang sudah di-ACC tidak dapat diubah." },
        { status: 409 }
      );
    }

    const { data: updated, error } = await admin
      .from("design_versions")
      .update(updates)
      .eq("id", versionId)
      .select("*")
      .single();

    if (error) throw error;

    if (updates.status === "changes_requested") {
      await admin.from("project_activity").insert({
        project_id: projectId,
        actor_name: check.owner.studioName || check.owner.email || "Desainer",
        action_type: "changes_requested",
        metadata: { versionLabel: version.label },
      });
    }

    // The client's open review must see "Revisi diminta" / new notes without a reload.
    await broadcastReviewEvent(check.project.share_token, "version_updated", {
      versionId,
      status: updated.status,
    });

    return NextResponse.json({ version: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
