"use client";

import { loadBrowserSupabaseClient } from "@/lib/supabase/client-lazy";

export interface VersionUploadFrameInput {
  file: File;
  title: string;
  width: number;
  height: number;
}

export interface VersionUploadInput {
  notes: string;
  frames: VersionUploadFrameInput[];
}

const THUMB_WIDTH = 320;
const THUMB_HEIGHT = 240; // 4:3, the shape of a rail tile; tall screenshots show their top part

/**
 * Builds the small WebP preview shown in the frame rail (a few dozen KB instead of up to 10 MB).
 * Returns null when the browser cannot do it; the upload then simply has no thumbnail.
 */
async function makeThumbnail(file: File): Promise<Blob | null> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = THUMB_WIDTH / bitmap.width;
    const drawHeight = Math.round(bitmap.height * scale);
    const height = Math.min(THUMB_HEIGHT, drawHeight);
    const canvas = document.createElement("canvas");
    canvas.width = THUMB_WIDTH;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(bitmap, 0, 0, THUMB_WIDTH, drawHeight);
    bitmap.close?.();
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/webp", 0.8)
    );
    // Some browsers silently fall back to PNG when they cannot encode WebP; the server only
    // accepts WebP thumbnails, so skip instead of uploading something it will discard.
    return blob && blob.type === "image/webp" ? blob : null;
  } catch {
    return null;
  }
}

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401)
    throw Object.assign(new Error("Sesi login kamu telah berakhir."), { status: 401 });
  if (!res.ok) throw new Error(data.error || "Upload gagal. Coba lagi.");
  return data as T;
}

/**
 * Uploads a new version: 1) ask the API for signed upload URLs, 2) send each image straight to
 * Supabase Storage (no file passes through a Vercel function), 3) ask the API to verify and record.
 * `onProgress(done, total)` reports finished images.
 */
export async function uploadDesignVersion(
  projectId: string,
  input: VersionUploadInput,
  onProgress?: (done: number, total: number) => void
): Promise<void> {
  const supabase = await loadBrowserSupabaseClient();
  if (!supabase) throw new Error("Supabase belum dikonfigurasi, upload tidak tersedia.");

  const { versionId, uploads } = await postJson<{
    versionId: string;
    uploads: {
      frameId: string;
      path: string;
      token: string;
      thumbPath?: string;
      thumbToken?: string;
    }[];
  }>(`/api/projects/${projectId}/versions/upload-urls`, {
    files: input.frames.map((f) => ({ type: f.file.type, size: f.file.size })),
  });

  let done = 0;
  onProgress?.(0, uploads.length);
  const thumbUploaded = new Set<number>();
  for (let i = 0; i < uploads.length; i++) {
    const { path, token, thumbPath, thumbToken } = uploads[i];
    const frame = input.frames[i];
    const bucket = supabase.storage.from("design-assets");
    const { error } = await bucket.uploadToSignedUrl(path, token, frame.file, {
      contentType: frame.file.type,
    });
    if (error) throw new Error(`Gagal mengunggah "${frame.file.name}". Coba lagi.`);

    // Best effort: a missing thumbnail only means the rail shows the full image.
    if (thumbPath && thumbToken) {
      const thumb = await makeThumbnail(frame.file);
      if (thumb) {
        const res = await bucket.uploadToSignedUrl(thumbPath, thumbToken, thumb, {
          contentType: "image/webp",
        });
        if (!res.error) thumbUploaded.add(i);
      }
    }
    done += 1;
    onProgress?.(done, uploads.length);
  }

  await postJson(`/api/projects/${projectId}/versions`, {
    versionId,
    notes: input.notes,
    frames: uploads.map((u, i) => ({
      frameId: u.frameId,
      path: u.path,
      thumbPath: thumbUploaded.has(i) ? u.thumbPath : undefined,
      title: input.frames[i].title,
      width: input.frames[i].width,
      height: input.frames[i].height,
    })),
  });
}
