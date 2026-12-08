import { randomUUID } from "node:crypto";
import { type NextRequest, NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { handleApiError } from "@/lib/supabase/http";
import { requireReviewContext } from "@/lib/supabase/review-http";
import { assertGuestNotFlooding } from "@/lib/security/input-limits";
import { assertCanMutateReview } from "@/lib/future/revision-policy";
import {
  ALLOWED_AUDIO_MIME,
  MAX_AUDIO_BYTES,
  audioPath,
  normalizeAudioMime,
} from "@/lib/upload/design-upload";
import type { DesignVersionRecord } from "@/lib/domain/types";

export async function POST(req: NextRequest, context: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await context.params;
    const ctx = await requireReviewContext(token);
    if ("response" in ctx) return ctx.response;

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "Payload JSON tidak valid." }, { status: 400 });
    }

    const mime = typeof body.type === "string" ? normalizeAudioMime(body.type) : "";
    const ext = ALLOWED_AUDIO_MIME[mime];
    if (!ext) {
      return NextResponse.json(
        { error: "Format audio tidak didukung. Gunakan WebM, Ogg, atau M4A." },
        { status: 400 }
      );
    }

    const size = typeof body.size === "number" ? body.size : 0;
    if (!Number.isFinite(size) || size <= 0 || size > MAX_AUDIO_BYTES) {
      return NextResponse.json({ error: "Ukuran voice note maksimal 1 MB." }, { status: 400 });
    }

    if (ctx.actor.role === "client" && ctx.actor.guestId) {
      await assertGuestNotFlooding(ctx.project.id, ctx.actor.guestId);
    }

    const admin = createAdminSupabaseClient();
    const { data: latestVersion } = await admin
      .from("design_versions")
      .select("*")
      .eq("project_id", ctx.project.id)
      .order("version_number", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (latestVersion) {
      assertCanMutateReview({
        project: ctx.project,
        version: latestVersion as DesignVersionRecord,
        actorRole: ctx.actor.role,
      });
    }

    const commentId = randomUUID();
    const path = audioPath(ctx.project.id, commentId, ext);
    const { data, error } = await admin.storage.from("design-assets").createSignedUploadUrl(path);

    if (error || !data) {
      throw error ?? new Error("Gagal membuat URL upload audio.");
    }

    return NextResponse.json({
      commentId,
      path: data.path ?? path,
      token: data.token,
      mime,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
