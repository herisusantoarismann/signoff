import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { handleApiError, requireOwnerProject } from "@/lib/supabase/http";
import {
  ALLOWED_UPLOAD_MIME,
  framePath,
  validatePlannedUploads,
  type PlannedFrameUpload,
} from "@/lib/upload/design-upload";

/**
 * Step 1 of a version upload: hands out one signed upload URL per frame so the browser can
 * upload straight to Storage (bypassing Vercel's ~4.5 MB request body limit).
 * Body: { files: [{ type, size }] }. Nothing is recorded until POST /versions finalizes.
 */
export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: projectId } = await context.params;
    const check = await requireOwnerProject(projectId);
    if ("response" in check) return check.response;

    if (check.project.archived_at) {
      return NextResponse.json(
        { error: "Proyek sedang diarsip. Kembalikan dulu sebelum mengunggah versi baru." },
        { status: 409 }
      );
    }

    const body = await req.json().catch(() => null);
    const files = body?.files as PlannedFrameUpload[] | undefined;
    const invalid = validatePlannedUploads(files);
    if (invalid) return NextResponse.json({ error: invalid }, { status: 400 });

    const admin = createAdminSupabaseClient();
    const versionId = crypto.randomUUID();
    const uploads: { frameId: string; path: string; token: string }[] = [];

    for (const file of files!) {
      const frameId = crypto.randomUUID();
      const path = framePath(projectId, versionId, frameId, ALLOWED_UPLOAD_MIME[file.type]);
      const { data, error } = await admin.storage
        .from("design-assets")
        .createSignedUploadUrl(path);
      if (error || !data) throw error ?? new Error("createSignedUploadUrl failed");
      uploads.push({ frameId, path, token: data.token });
    }

    return NextResponse.json({ versionId, uploads });
  } catch (err) {
    return handleApiError(err);
  }
}
