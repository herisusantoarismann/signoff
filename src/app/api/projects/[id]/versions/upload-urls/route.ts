import crypto from "node:crypto";
import { type NextRequest, NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { handleApiError, requireOwnerProject } from "@/lib/supabase/http";
import {
  allowedUploadExtension,
  framePath,
  thumbPath,
  validatePlannedUploads,
  type PlannedFrameUpload,
} from "@/lib/upload/design-upload";

/**
 * Step 1 of a version upload: hands out one signed upload URL per frame so the browser can
 * upload straight to Storage (bypassing Vercel's ~4.5 MB request body limit).
 * Body: { files: [{ type, size }] }. Nothing is recorded until POST /versions finalizes.
 */
export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { id: projectId } = await context.params;
    const check = await requireOwnerProject(projectId, "designer");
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
    const uploads: {
      frameId: string;
      path: string;
      token: string;
      thumbPath: string;
      thumbToken: string;
    }[] = [];

    for (const file of files!) {
      const ext = allowedUploadExtension(file.type)!;
      const frameId = crypto.randomUUID();
      const path = framePath(projectId, versionId, frameId, ext);
      const thumb = thumbPath(projectId, versionId, frameId);
      const bucket = admin.storage.from("design-assets");
      const [main, small] = await Promise.all([
        bucket.createSignedUploadUrl(path),
        bucket.createSignedUploadUrl(thumb),
      ]);
      if (main.error || !main.data) throw main.error ?? new Error("createSignedUploadUrl failed");
      if (small.error || !small.data)
        throw small.error ?? new Error("createSignedUploadUrl failed");
      uploads.push({
        frameId,
        path,
        token: main.data.token,
        thumbPath: thumb,
        thumbToken: small.data.token,
      });
    }

    return NextResponse.json({ versionId, uploads });
  } catch (err) {
    return handleApiError(err);
  }
}
