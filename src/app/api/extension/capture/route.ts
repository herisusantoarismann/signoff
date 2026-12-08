import crypto from "node:crypto";
import { type NextRequest, NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { broadcastReviewEvent } from "@/lib/supabase/broadcast";
import { enqueueOrDispatchNotification } from "@/lib/notifications/dispatch";
import { authenticateExtensionBearer } from "@/lib/security/extension-tokens";
import { handleApiError } from "@/lib/supabase/http";
import {
  ALLOWED_UPLOAD_MIME,
  MAX_FRAME_BYTES,
  framePath,
  isUuid,
  sniffImageMime,
} from "@/lib/upload/design-upload";

interface CaptureFrameInput {
  title?: string;
  imageBase64?: string;
  width?: number;
  height?: number;
  sourceUrl?: string;
  viewport?: string;
  browserVersion?: string;
  consoleErrors?: unknown;
}

function decodeImageDataUrl(raw: string): Uint8Array | null {
  const clean = raw.includes(",") ? (raw.split(",")[1] ?? "") : raw;
  const trimmed = clean.trim();
  if (!trimmed) return null;
  try {
    return new Uint8Array(Buffer.from(trimmed, "base64"));
  } catch {
    return null;
  }
}

function sanitizeTelemetry(c: CaptureFrameInput): Record<string, unknown> {
  const meta: Record<string, unknown> = { captureSource: "chrome_extension" };
  if (typeof c.sourceUrl === "string" && c.sourceUrl.trim()) {
    meta.sourceUrl = c.sourceUrl.trim().slice(0, 500);
  }
  if (typeof c.viewport === "string" && c.viewport.trim()) {
    meta.viewport = c.viewport.trim().slice(0, 60);
  }
  if (typeof c.browserVersion === "string" && c.browserVersion.trim()) {
    meta.browserVersion = c.browserVersion.trim().slice(0, 120);
  }
  if (Array.isArray(c.consoleErrors)) {
    const errors = c.consoleErrors
      .filter((e): e is string => typeof e === "string" && e.trim().length > 0)
      .slice(0, 20)
      .map((e) => e.trim().slice(0, 300));
    if (errors.length > 0) meta.consoleErrors = errors;
  }
  return meta;
}

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

/**
 * Lists non-archived projects owned by the extension token holder so the popup picker stays in sync.
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await authenticateExtensionBearer(req.headers.get("authorization"));
    if (!auth) {
      return NextResponse.json(
        { error: "Token ekstensi tidak valid atau sudah dicabut." },
        { status: 401, headers: CORS_HEADERS }
      );
    }

    const admin = createAdminSupabaseClient();
    const { data, error } = await admin
      .from("projects")
      .select("id, title, share_token")
      .eq("owner_id", auth.ownerId)
      .is("archived_at", null)
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) throw error;

    return NextResponse.json({ projects: data ?? [] }, { headers: CORS_HEADERS });
  } catch (err) {
    return handleApiError(err);
  }
}

/**
 * Uploads captured full-page screenshots + console telemetry from the SignOff Chrome Extension
 * directly as a new version in a project owned by the bearer token holder.
 */
export async function POST(req: NextRequest) {
  try {
    const auth = await authenticateExtensionBearer(req.headers.get("authorization"));
    if (!auth) {
      return NextResponse.json(
        { error: "Token ekstensi tidak valid atau sudah dicabut." },
        { status: 401, headers: CORS_HEADERS }
      );
    }

    const body = await req.json().catch(() => null);
    const projectId = body?.projectId;
    const notes =
      typeof body?.notes === "string"
        ? body.notes.trim().slice(0, 5000)
        : "Capture via Chrome Extension";
    const captures = body?.captures as CaptureFrameInput[] | undefined;

    if (
      !isUuid(projectId) ||
      !Array.isArray(captures) ||
      captures.length === 0 ||
      captures.length > 10
    ) {
      return NextResponse.json(
        { error: "Pilih proyek dan kirim 1–10 hasil capture yang valid." },
        { status: 400, headers: CORS_HEADERS }
      );
    }

    const admin = createAdminSupabaseClient();
    const { data: project } = await admin
      .from("projects")
      .select("id, owner_id, share_token, archived_at")
      .eq("id", projectId)
      .eq("owner_id", auth.ownerId)
      .maybeSingle();

    if (!project) {
      return NextResponse.json(
        { error: "Proyek tidak ditemukan." },
        { status: 404, headers: CORS_HEADERS }
      );
    }
    if (project.archived_at) {
      return NextResponse.json(
        { error: "Proyek sedang diarsip." },
        { status: 409, headers: CORS_HEADERS }
      );
    }

    const decoded: {
      frameId: string;
      path: string;
      mime: string;
      bytes: Uint8Array;
      title: string;
      width: number;
      height: number;
      meta: Record<string, unknown>;
    }[] = [];

    const versionId = crypto.randomUUID();
    for (let i = 0; i < captures.length; i++) {
      const cap = captures[i];
      if (!cap || typeof cap.imageBase64 !== "string") {
        return NextResponse.json(
          { error: `Gambar capture #${i + 1} kosong.` },
          { status: 400, headers: CORS_HEADERS }
        );
      }
      const bytes = decodeImageDataUrl(cap.imageBase64);
      if (!bytes || bytes.byteLength <= 0 || bytes.byteLength > MAX_FRAME_BYTES) {
        return NextResponse.json(
          { error: `Ukuran capture #${i + 1} tidak valid (maks 10 MB).` },
          { status: 400, headers: CORS_HEADERS }
        );
      }
      const mime = sniffImageMime(bytes);
      const ext = mime ? ALLOWED_UPLOAD_MIME[mime] : null;
      if (!mime || !ext) {
        return NextResponse.json(
          { error: `Format capture #${i + 1} harus PNG, JPEG, atau WebP valid.` },
          { status: 400, headers: CORS_HEADERS }
        );
      }
      const frameId = crypto.randomUUID();
      decoded.push({
        frameId,
        path: framePath(projectId, versionId, frameId, ext),
        mime,
        bytes,
        title:
          (typeof cap.title === "string" && cap.title.trim().slice(0, 120)) || `Capture ${i + 1}`,
        width: Math.min(20000, Math.max(1, Math.round(Number(cap.width) || 1440))),
        height: Math.min(40000, Math.max(1, Math.round(Number(cap.height) || 900))),
        meta: sanitizeTelemetry(cap),
      });
    }

    const bucket = admin.storage.from("design-assets");
    const uploadedPaths: string[] = [];
    for (const item of decoded) {
      const { error: upErr } = await bucket.upload(item.path, item.bytes, {
        contentType: item.mime,
        upsert: false,
      });
      if (upErr) {
        if (uploadedPaths.length > 0) await bucket.remove(uploadedPaths);
        throw upErr;
      }
      uploadedPaths.push(item.path);
    }

    const { data: existingVersions } = await admin
      .from("design_versions")
      .select("version_number")
      .eq("project_id", projectId)
      .order("version_number", { ascending: false })
      .limit(1);
    const nextVersionNumber = (existingVersions?.[0]?.version_number ?? 0) + 1;
    const label = `v${nextVersionNumber}`;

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
      })
      .select("*")
      .single();
    if (verErr) {
      await bucket.remove(uploadedPaths);
      throw verErr;
    }

    const { data: insertedFrames, error: frameErr } = await admin
      .from("design_frames")
      .insert(
        decoded.map((item, i) => ({
          id: item.frameId,
          version_id: versionId,
          project_id: projectId,
          title: item.title,
          media_type: "image",
          image_path: item.path,
          width_px: item.width,
          height_px: item.height,
          sort_order: i,
          frame_meta: item.meta,
        }))
      )
      .select("*");
    if (frameErr) {
      await admin.from("design_versions").delete().eq("id", versionId);
      await bucket.remove(uploadedPaths);
      throw frameErr;
    }

    await admin.from("project_activity").insert({
      project_id: projectId,
      actor_name: auth.studioName || "Desainer",
      action_type: "extension_captured",
      metadata: {
        versionLabel: label,
        frameCount: insertedFrames?.length ?? decoded.length,
        sourceUrl: decoded[0]?.meta.sourceUrl,
      },
    });

    await broadcastReviewEvent(project.share_token, "version_created", { version: versionRow });

    void enqueueOrDispatchNotification({
      projectId,
      recipientKind: "client",
      eventType: "extension_captured",
      title: `Capture ${label} siap direview`,
      body: `${decoded.length} screenshot capture baru ditambahkan.`,
      targetPath: `/r/${project.share_token}`,
    }).catch(() => undefined);

    return NextResponse.json(
      { version: versionRow, frames: insertedFrames ?? [] },
      { status: 201, headers: CORS_HEADERS }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
