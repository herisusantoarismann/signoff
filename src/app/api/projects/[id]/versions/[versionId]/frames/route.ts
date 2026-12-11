import { type NextRequest, NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { broadcastReviewEvent } from "@/lib/supabase/broadcast";
import { handleApiError, requireOwnerProject } from "@/lib/supabase/http";
import { MAX_FRAMES_PER_VERSION } from "@/lib/upload/design-upload";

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
        { error: "Proyek sedang diarsip (read-only). Kembalikan dulu untuk mengubah frame." },
        { status: 409 }
      );
    }

    const body = await req.json().catch(() => null);
    const items: unknown[] =
      body && typeof body === "object" && Array.isArray(body.frames) ? body.frames : [];
    if (items.length === 0) {
      return NextResponse.json({ error: "Daftar frame kosong." }, { status: 400 });
    }
    if (items.length > MAX_FRAMES_PER_VERSION) {
      return NextResponse.json(
        { error: "Terlalu banyak frame dalam satu permintaan." },
        { status: 400 }
      );
    }

    const admin = createAdminSupabaseClient();
    // The version must belong to this project; otherwise an owner could read (and broadcast)
    // another project's frames by passing its version id.
    const { data: version } = await admin
      .from("design_versions")
      .select("id")
      .eq("id", versionId)
      .eq("project_id", projectId)
      .maybeSingle();
    if (!version) {
      return NextResponse.json({ error: "Versi tidak ditemukan." }, { status: 404 });
    }

    for (const raw of items) {
      if (!raw || typeof raw !== "object") continue;
      const item = raw as { id?: unknown; title?: unknown; sortOrder?: unknown };
      if (typeof item.id !== "string") continue;
      const updates: Record<string, unknown> = {};
      if (typeof item.title === "string" && item.title.trim()) {
        updates.title = item.title.trim().slice(0, 120);
      }
      if (typeof item.sortOrder === "number" && Number.isInteger(item.sortOrder)) {
        updates.sort_order = item.sortOrder;
      }
      if (Object.keys(updates).length > 0) {
        await admin
          .from("design_frames")
          .update(updates)
          .eq("id", item.id)
          .eq("version_id", versionId)
          .eq("project_id", projectId);
      }
    }

    const { data: updatedFrames } = await admin
      .from("design_frames")
      .select("*")
      .eq("version_id", versionId)
      .eq("project_id", projectId)
      .order("sort_order", { ascending: true });

    await broadcastReviewEvent(check.project.share_token, "frames_updated", {
      versionId,
      frames: updatedFrames ?? [],
    });

    return NextResponse.json({ frames: updatedFrames ?? [] });
  } catch (err) {
    return handleApiError(err);
  }
}
