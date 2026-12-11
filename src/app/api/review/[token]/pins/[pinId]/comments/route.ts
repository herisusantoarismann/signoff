import { type NextRequest, NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { broadcastReviewEvent } from "@/lib/supabase/broadcast";
import { enqueueOrDispatchNotification } from "@/lib/notifications/dispatch";
import { assertCanMutateReview } from "@/lib/future/revision-policy";
import { handleApiError } from "@/lib/supabase/http";
import { requireReviewContext } from "@/lib/supabase/review-http";
import { assertGuestNotFlooding, cleanCommentBody } from "@/lib/security/input-limits";
import { MAX_AUDIO_BYTES, MAX_AUDIO_SECONDS, sniffAudioMime } from "@/lib/upload/design-upload";
import type { DesignVersionRecord } from "@/lib/domain/types";

function formatVoiceNoteFallback(durationSec: unknown): string {
  if (typeof durationSec === "number" && Number.isFinite(durationSec) && durationSec > 0) {
    const clamped = Math.min(MAX_AUDIO_SECONDS, Math.round(durationSec));
    const mins = Math.floor(clamped / 60);
    const secs = String(clamped % 60).padStart(2, "0");
    return `Voice note (${mins}:${secs})`;
  }
  return "Voice note";
}

function isValidAudioAttachmentPath(projectId: string, value: string): boolean {
  if (value.includes("..")) return false;
  const prefix = `projects/${projectId}/audio/`;
  if (!value.startsWith(prefix)) return false;
  return /\.(webm|ogg|m4a)$/.test(value);
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ token: string; pinId: string }> }
) {
  try {
    const { token, pinId } = await context.params;
    const ctx = await requireReviewContext(token);
    if ("response" in ctx) return ctx.response;

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "Payload JSON tidak valid." }, { status: 400 });
    }
    const rawAttachmentPath =
      typeof body.attachmentPath === "string" ? body.attachmentPath.trim() : "";
    const rawText = typeof body.body === "string" ? body.body.trim() : "";
    const commentText =
      rawText.length > 0 || !rawAttachmentPath
        ? cleanCommentBody(body.body)
        : formatVoiceNoteFallback(body.durationSec);

    if (rawAttachmentPath && !isValidAudioAttachmentPath(ctx.project.id, rawAttachmentPath)) {
      return NextResponse.json({ error: "Path lampiran audio tidak valid." }, { status: 400 });
    }

    if (ctx.actor.role === "client" && ctx.actor.guestId) {
      await assertGuestNotFlooding(ctx.project.id, ctx.actor.guestId);
    }

    const admin = createAdminSupabaseClient();
    const { data: pin } = await admin
      .from("pins")
      .select("*")
      .eq("id", pinId)
      .eq("project_id", ctx.project.id)
      .maybeSingle();

    if (!pin) {
      return NextResponse.json({ error: "Pin tidak ditemukan." }, { status: 404 });
    }
    if (pin.visibility === "internal_team" && ctx.actor.role !== "owner") {
      return NextResponse.json({ error: "Pin internal hanya untuk tim." }, { status: 403 });
    }
    if (pin.submitted_at === null) {
      return NextResponse.json(
        { error: "Pin masih berstatus draft. Kirim feedback terlebih dahulu." },
        { status: 409 }
      );
    }

    const { data: frame } = await admin
      .from("design_frames")
      .select("version_id")
      .eq("id", pin.frame_id)
      .single();
    const { data: version } = await admin
      .from("design_versions")
      .select("*")
      .eq("id", frame?.version_id)
      .single();

    assertCanMutateReview({
      project: ctx.project,
      version: version as DesignVersionRecord,
      actorRole: ctx.actor.role,
    });

    if (rawAttachmentPath) {
      const { data: fileBlob, error: dlErr } = await admin.storage
        .from("design-assets")
        .download(rawAttachmentPath);
      if (dlErr || !fileBlob) {
        return NextResponse.json({ error: "Lampiran audio tidak ditemukan." }, { status: 400 });
      }
      const bytes = new Uint8Array(await fileBlob.arrayBuffer());
      if (bytes.byteLength === 0 || bytes.byteLength > MAX_AUDIO_BYTES || !sniffAudioMime(bytes)) {
        await admin.storage
          .from("design-assets")
          .remove([rawAttachmentPath])
          .catch(() => undefined);
        return NextResponse.json(
          { error: "File audio tidak valid atau terlalu besar." },
          { status: 400 }
        );
      }
    }

    const insertPayload: Record<string, unknown> = {
      pin_id: pinId,
      project_id: ctx.project.id,
      author_name: ctx.actor.name,
      author_role: ctx.actor.role,
      author_session_id: ctx.actor.guestId ?? null,
      body: commentText,
    };
    if (rawAttachmentPath) {
      insertPayload.attachment_path = rawAttachmentPath;
      insertPayload.attachment_kind = "audio";
    }

    const { data: comment, error } = await admin
      .from("pin_comments")
      .insert(insertPayload)
      .select("*")
      .single();

    if (error) throw error;

    let responseComment = comment;
    if (rawAttachmentPath && comment) {
      const { data: signed } = await admin.storage
        .from("design-assets")
        .createSignedUrl(rawAttachmentPath, 60 * 60);
      responseComment = {
        ...comment,
        attachment_url: signed?.signedUrl ?? null,
      };
    }

    if (pin.visibility !== "internal_team") {
      await admin.from("project_activity").insert({
        project_id: ctx.project.id,
        actor_name: ctx.actor.name,
        action_type: "comment_added",
        metadata: { pinNumber: pin.pin_number },
      });

      await broadcastReviewEvent(ctx.project.share_token, "comment_created", {
        comment,
      });

      void enqueueOrDispatchNotification({
        projectId: ctx.project.id,
        recipientKind: ctx.actor.role === "owner" ? "client" : "owner",
        eventType: "comment_added",
        title: `Balasan baru di Pin #${pin.pin_number}`,
        body: `${ctx.actor.name}: ${commentText.slice(0, 80)}`,
        targetPath:
          ctx.actor.role === "owner"
            ? `/r/${ctx.project.share_token}?pin=${pinId}`
            : `/projects/${ctx.project.id}?pin=${pinId}`,
      }).catch(() => undefined);
    }

    return NextResponse.json({ comment: responseComment }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
