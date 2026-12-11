/**
 * Upload rules shared by the browser and the API.
 *
 * Images go straight from the browser to Supabase Storage through signed upload URLs:
 * Vercel functions accept request bodies of only ~4.5 MB, while a frame may be up to 10 MB.
 * The API then verifies every uploaded object before recording the version.
 */

export const ALLOWED_UPLOAD_MIME: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};
export const ALLOWED_VIDEO_MIME: Record<string, string> = {
  "video/mp4": "mp4",
  "video/webm": "webm",
};
export const ALLOWED_AUDIO_MIME: Record<string, string> = {
  "audio/webm": "webm",
  "audio/ogg": "ogg",
  "audio/mp4": "m4a",
};

export function allowedUploadExtension(mime: string): string | null {
  return ALLOWED_UPLOAD_MIME[mime] ?? ALLOWED_VIDEO_MIME[mime] ?? null;
}

export const MAX_FRAME_BYTES = 10 * 1024 * 1024;
export const MAX_FRAMES_PER_VERSION = 30;
export const MAX_AUDIO_BYTES = 1024 * 1024;
export const MAX_AUDIO_SECONDS = 60;

export function normalizeAudioMime(raw: string): string {
  return raw.split(";")[0]?.trim().toLowerCase() ?? "";
}

export function audioPath(projectId: string, commentId: string, ext: string): string {
  return `projects/${projectId}/audio/${commentId}.${ext}`;
}

export function paymentProofPath(projectId: string, invoiceId: string, ext: string): string {
  return `projects/${projectId}/payments/${invoiceId}.${ext}`;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}

/** Small preview (WebP, ~320px wide) uploaded next to each frame for the frame rail. */
export const MAX_THUMB_BYTES = 300 * 1024;

export function thumbPath(projectId: string, versionId: string, frameId: string): string {
  return `projects/${projectId}/versions/${versionId}/${frameId}.thumb.webp`;
}

/** Storage path a frame must live at. Anything else is rejected at finalize. */
export function framePath(
  projectId: string,
  versionId: string,
  frameId: string,
  ext: string
): string {
  return `projects/${projectId}/versions/${versionId}/${frameId}.${ext}`;
}

/** Detects the real image type from the file's first bytes (the browser's MIME label can lie). */
export function sniffImageMime(bytes: Uint8Array): string | null {
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }
  return null;
}

/** Detects valid MP4 (ISO-BMFF ftyp box) or WebM (EBML header) from initial bytes. */
export function sniffVideoMime(bytes: Uint8Array): string | null {
  if (
    bytes.length >= 12 &&
    bytes[4] === 0x66 &&
    bytes[5] === 0x74 &&
    bytes[6] === 0x79 &&
    bytes[7] === 0x70
  ) {
    return "video/mp4";
  }
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x1a &&
    bytes[1] === 0x45 &&
    bytes[2] === 0xdf &&
    bytes[3] === 0xa3
  ) {
    return "video/webm";
  }
  return null;
}

/** Detects valid WebM/Opus, Ogg/Opus, or MP4 audio containers from initial bytes. */
export function sniffAudioMime(bytes: Uint8Array): string | null {
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x1a &&
    bytes[1] === 0x45 &&
    bytes[2] === 0xdf &&
    bytes[3] === 0xa3
  ) {
    return "audio/webm";
  }
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x4f &&
    bytes[1] === 0x67 &&
    bytes[2] === 0x67 &&
    bytes[3] === 0x53
  ) {
    return "audio/ogg";
  }
  if (
    bytes.length >= 12 &&
    bytes[4] === 0x66 &&
    bytes[5] === 0x74 &&
    bytes[6] === 0x79 &&
    bytes[7] === 0x70
  ) {
    return "audio/mp4";
  }
  return null;
}

export interface PlannedFrameUpload {
  type: string;
  size: number;
}

/** Validates planned frame/video uploads. Returns an Indonesian error message or null. */
export function validatePlannedUploads(files: unknown): string | null {
  if (!Array.isArray(files) || files.length === 0) {
    return "Minimal 1 gambar desain (PNG, JPG, WebP) atau video (MP4/WebM) wajib diunggah.";
  }
  if (files.length > MAX_FRAMES_PER_VERSION) {
    return `Maksimal ${MAX_FRAMES_PER_VERSION} frame per versi.`;
  }
  for (const f of files as PlannedFrameUpload[]) {
    if (!f || typeof f.type !== "string" || !allowedUploadExtension(f.type)) {
      return "Format file tidak didukung. Gunakan PNG, JPG, WebP, MP4, atau WebM.";
    }
    if (typeof f.size !== "number" || f.size <= 0 || f.size > MAX_FRAME_BYTES) {
      return "Ukuran file melebihi batas maksimal 10 MB.";
    }
  }
  return null;
}
