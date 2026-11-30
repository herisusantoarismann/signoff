"use client";

import { createBrowserSupabaseClient } from "@/lib/supabase/client";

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

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) throw Object.assign(new Error("Sesi login kamu telah berakhir."), { status: 401 });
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
  const supabase = createBrowserSupabaseClient();
  if (!supabase) throw new Error("Supabase belum dikonfigurasi, upload tidak tersedia.");

  const { versionId, uploads } = await postJson<{
    versionId: string;
    uploads: { frameId: string; path: string; token: string }[];
  }>(`/api/projects/${projectId}/versions/upload-urls`, {
    files: input.frames.map((f) => ({ type: f.file.type, size: f.file.size })),
  });

  let done = 0;
  onProgress?.(0, uploads.length);
  for (let i = 0; i < uploads.length; i++) {
    const { path, token } = uploads[i];
    const frame = input.frames[i];
    const { error } = await supabase.storage
      .from("design-assets")
      .uploadToSignedUrl(path, token, frame.file, { contentType: frame.file.type });
    if (error) throw new Error(`Gagal mengunggah "${frame.file.name}". Coba lagi.`);
    done += 1;
    onProgress?.(done, uploads.length);
  }

  await postJson(`/api/projects/${projectId}/versions`, {
    versionId,
    notes: input.notes,
    frames: uploads.map((u, i) => ({
      frameId: u.frameId,
      path: u.path,
      title: input.frames[i].title,
      width: input.frames[i].width,
      height: input.frames[i].height,
    })),
  });
}
