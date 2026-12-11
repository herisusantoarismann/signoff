import { type NextRequest, NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { broadcastReviewEvent } from "@/lib/supabase/broadcast";
import { enqueueOrDispatchNotification } from "@/lib/notifications/dispatch";
import { handleApiError, requireOwnerProject } from "@/lib/supabase/http";
import {
  ALLOWED_UPLOAD_MIME,
  ALLOWED_VIDEO_MIME,
  MAX_FRAMES_PER_VERSION,
  MAX_FRAME_BYTES,
  MAX_THUMB_BYTES,
  framePath,
  isUuid,
  sniffImageMime,
  sniffVideoMime,
  thumbPath,
} from "@/lib/upload/design-upload";

interface FinalizeFrame {
  frameId: string;
  path: string;
  /** Optional small preview at `{frameId}.thumb.webp`; ignored (not fatal) when invalid. */
  thumbPath?: string;
  title?: string;
  width?: number;
  height?: number;
  mediaType?: "image" | "pdf_page" | "video";
  frameMeta?: Record<string, unknown>;
}

function sanitizeFrameMeta(
  rawMeta: unknown,
  thumbPathValid?: string
): Record<string, unknown> | null {
  const out: Record<string, unknown> = {};
  if (thumbPathValid) out.thumb_path = thumbPathValid;
  if (rawMeta && typeof rawMeta === "object" && !Array.isArray(rawMeta)) {
    const obj = rawMeta as Record<string, unknown>;
    if (typeof obj.pageNumber === "number" && Number.isFinite(obj.pageNumber)) {
      out.pageNumber = Math.max(1, Math.round(obj.pageNumber));
    }
    if (typeof obj.totalPages === "number" && Number.isFinite(obj.totalPages)) {
      out.totalPages = Math.max(1, Math.round(obj.totalPages));
    }
    if (typeof obj.sourceFileName === "string" && obj.sourceFileName.trim()) {
      out.sourceFileName = obj.sourceFileName.trim().slice(0, 120);
    }
    if (
      typeof obj.durationMs === "number" &&
      Number.isFinite(obj.durationMs) &&
      obj.durationMs >= 0
    ) {
      out.durationMs = Math.round(obj.durationMs);
    }
  }
  return Object.keys(out).length > 0 ? out : null;
}

/**
 * Step 2 of a version upload (step 1: POST /versions/upload-urls, then the browser uploads
 * each image straight to Storage). Body: { versionId, notes, frames: [{ frameId, path, title,
 * width, height }] }.
 *
 * Every object is verified before anything is recorded: it must sit at the exact path issued
 * for this project/version/frame, be at most 10 MB, and really be a PNG/JPEG/WebP (checked from
 * the file's bytes, not its label). On any failure the uploaded objects are removed.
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
    const versionId = body?.versionId;
    const notes = typeof body?.notes === "string" ? body.notes.trim().slice(0, 5000) : "";
    const frames = body?.frames as FinalizeFrame[] | undefined;

    if (!isUuid(versionId) || !Array.isArray(frames) || frames.length === 0) {
      return NextResponse.json({ error: "Data upload tidak valid." }, { status: 400 });
    }
    if (frames.length > MAX_FRAMES_PER_VERSION) {
      return NextResponse.json(
        { error: `Maksimal ${MAX_FRAMES_PER_VERSION} frame per versi.` },
        { status: 400 }
      );
    }

    const admin = createAdminSupabaseClient();
    const bucket = admin.storage.from("design-assets");
    const folder = `projects/${projectId}/versions/${versionId}`;
    const issuedPaths = frames
      .flatMap((f) => [f?.path, f?.thumbPath])
      .filter((p): p is string => typeof p === "string" && p.startsWith(`${folder}/`));

    const reject = async (message: string) => {
      if (issuedPaths.length > 0) await bucket.remove(issuedPaths);
      return NextResponse.json({ error: message }, { status: 400 });
    };

    // 1. Paths must be exactly the ones this route family issues (and frameIds unique).
    const extByPath = new Map<string, string>();
    const seenFrameIds = new Set<string>();
    for (const f of frames) {
      if (!f || !isUuid(f.frameId) || typeof f.path !== "string") {
        return reject("Data frame tidak valid.");
      }
      if (seenFrameIds.has(f.frameId)) {
        return reject("Ada ID frame duplikat dalam satu upload.");
      }
      seenFrameIds.add(f.frameId);
      const allExts = [...Object.values(ALLOWED_UPLOAD_MIME), ...Object.values(ALLOWED_VIDEO_MIME)];
      const ext = allExts.find((e) => f.path === framePath(projectId, versionId, f.frameId, e));
      if (!ext) return reject("Lokasi file tidak valid.");
      extByPath.set(f.path, ext);
    }

    // 2. Objects must exist and be within the size limit.
    const { data: listed, error: listErr } = await bucket.list(folder, { limit: 100 });
    if (listErr) throw listErr;
    const sizeByName = new Map(
      (listed ?? []).map((o) => [
        o.name,
        Number((o.metadata as { size?: number } | null)?.size ?? 0),
      ])
    );
    for (const f of frames) {
      const name = f.path.slice(folder.length + 1);
      const size = sizeByName.get(name);
      if (size === undefined) return reject("Ada file yang belum selesai diunggah. Coba lagi.");
      if (size <= 0 || size > MAX_FRAME_BYTES)
        return reject("Ukuran file melebihi batas maksimal 10 MB.");
    }

    // 3. Content must really be an image or video matching the declared extension.
    const mimeExtMap: Record<string, string> = { ...ALLOWED_UPLOAD_MIME, ...ALLOWED_VIDEO_MIME };
    for (const f of frames) {
      const { data: blob, error: dlErr } = await bucket.download(f.path);
      if (dlErr || !blob) throw dlErr ?? new Error("download failed");
      const head = new Uint8Array(await blob.slice(0, 16).arrayBuffer());
      const mime = sniffImageMime(head) ?? sniffVideoMime(head);
      if (!mime || mimeExtMap[mime] !== extByPath.get(f.path)) {
        return reject("Salah satu file bukan gambar PNG/JPG/WebP atau video MP4/WebM yang valid.");
      }
    }

    // 3b. Thumbnails are optional: keep one only if it sits at the expected path, exists, is
    // small and really is WebP. A bad thumbnail never fails the upload; the rail then falls
    // back to the full image.
    const validThumbByFrame = new Map<string, string>();
    const rejectedThumbs: string[] = [];
    for (const f of frames) {
      if (typeof f.thumbPath !== "string") continue;
      const expected = thumbPath(projectId, versionId, f.frameId);
      const size = sizeByName.get(expected.slice(folder.length + 1));
      let ok =
        f.thumbPath === expected && size !== undefined && size > 0 && size <= MAX_THUMB_BYTES;
      if (ok) {
        const { data: blob } = await bucket.download(expected);
        const head = blob
          ? new Uint8Array(await blob.slice(0, 16).arrayBuffer())
          : new Uint8Array();
        ok = sniffImageMime(head) === "image/webp";
      }
      if (ok) validThumbByFrame.set(f.frameId, expected);
      else if (f.thumbPath.startsWith(`${folder}/`) && size !== undefined)
        rejectedThumbs.push(f.thumbPath);
    }
    if (rejectedThumbs.length > 0) await bucket.remove(rejectedThumbs);

    // 4. Record the version and its frames.
    const { data: existingVersions } = await admin
      .from("design_versions")
      .select("version_number")
      .eq("project_id", projectId)
      .order("version_number", { ascending: false })
      .limit(1);
    const nextVersionNumber = (existingVersions?.[0]?.version_number ?? 0) + 1;
    const label = `v${nextVersionNumber}`;
    const versionMode =
      body?.versionMode === "concept_vote" && frames.length >= 2 ? "concept_vote" : "standard";

    const { data: versionRow, error: verErr } = await admin
      .from("design_versions")
      .insert({
        id: versionId,
        project_id: projectId,
        version_number: nextVersionNumber,
        round_number: Math.max(0, nextVersionNumber - 1),
        label,
        notes,
        status: "in_review",
        ...(versionMode !== "standard" ? { version_mode: versionMode } : {}),
      })
      .select("*")
      .single();

    if (verErr) {
      // 23505 = unique violation: another upload claimed this version number at the same time.
      if ((verErr as { code?: string }).code === "23505") {
        return NextResponse.json(
          {
            error: "Ada upload versi lain yang baru selesai. Muat ulang lalu coba lagi.",
            code: "VERSION_CONFLICT",
          },
          { status: 409 }
        );
      }
      throw verErr;
    }

    const framesToInsert = frames.map((f, i) => ({
      id: f.frameId,
      version_id: versionId,
      project_id: projectId,
      title: (typeof f.title === "string" && f.title.trim().slice(0, 120)) || `Frame ${i + 1}`,
      media_type: f.mediaType === "pdf_page" || f.mediaType === "video" ? f.mediaType : "image",
      image_path: f.path,
      width_px: Math.min(20000, Math.max(1, Math.round(Number(f.width) || 1280))),
      height_px: Math.min(40000, Math.max(1, Math.round(Number(f.height) || 800))),
      sort_order: i,
      frame_meta: sanitizeFrameMeta(f.frameMeta, validThumbByFrame.get(f.frameId)),
    }));

    const { data: insertedFrames, error: framesErr } = await admin
      .from("design_frames")
      .insert(framesToInsert)
      .select("*");
    if (framesErr) {
      await admin.from("design_versions").delete().eq("id", versionId);
      await bucket.remove(issuedPaths);
      throw framesErr;
    }

    await admin.from("project_activity").insert({
      project_id: projectId,
      actor_name: check.owner.studioName || check.owner.email || "Desainer",
      action_type: "version_uploaded",
      metadata: { versionLabel: label, frameCount: insertedFrames?.length ?? 0 },
    });

    await broadcastReviewEvent(check.project.share_token, "version_created", {
      version: versionRow,
    });

    void enqueueOrDispatchNotification({
      projectId,
      recipientKind: "client",
      eventType: "version_uploaded",
      title: `${check.project.title} · ${label} siap direview`,
      body: `Desainer mengunggah ${label} (${insertedFrames?.length ?? 0} frame).`,
      targetPath: `/r/${check.project.share_token}`,
    }).catch(() => undefined);

    return NextResponse.json(
      { version: versionRow, frames: insertedFrames ?? [] },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
