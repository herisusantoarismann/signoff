import { type NextRequest, NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { broadcastReviewEvent } from "@/lib/supabase/broadcast";
import { enqueueOrDispatchNotification } from "@/lib/notifications/dispatch";
import { assertGuestNotFlooding } from "@/lib/security/input-limits";
import { handleApiError } from "@/lib/supabase/http";
import { requireReviewContext } from "@/lib/supabase/review-http";
import { MAX_FRAME_BYTES, sniffImageMime } from "@/lib/upload/design-upload";

function isValidProofPath(projectId: string, invoiceId: string, path: string): boolean {
  if (path.includes("..")) return false;
  const prefix = `projects/${projectId}/payments/${invoiceId}-`;
  return path.startsWith(prefix) && /\.(png|jpg|webp)$/.test(path);
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ token: string; invoiceId: string }> }
) {
  try {
    const { token, invoiceId } = await context.params;
    const ctx = await requireReviewContext(token);
    if ("response" in ctx) return ctx.response;

    const body = await req.json().catch(() => null);
    const proofPath = typeof body?.proofPath === "string" ? body.proofPath.trim() : "";
    const methodLabel =
      typeof body?.methodLabel === "string" ? body.methodLabel.trim().slice(0, 80) : "";
    const note =
      typeof body?.note === "string" && body.note.trim() ? body.note.trim().slice(0, 300) : null;

    if (!proofPath || !isValidProofPath(ctx.project.id, invoiceId, proofPath)) {
      return NextResponse.json({ error: "Path bukti pembayaran tidak valid." }, { status: 400 });
    }
    if (!methodLabel) {
      return NextResponse.json(
        { error: "Pilih metode transfer/e-wallet/QRIS yang digunakan." },
        { status: 400 }
      );
    }

    if (ctx.actor.role === "client" && ctx.actor.guestId) {
      await assertGuestNotFlooding(ctx.project.id, ctx.actor.guestId);
    }

    const admin = createAdminSupabaseClient();
    const { data: existing } = await admin
      .from("payment_invoices")
      .select("id, status, title")
      .eq("id", invoiceId)
      .eq("project_id", ctx.project.id)
      .maybeSingle();

    if (!existing) {
      return NextResponse.json({ error: "Tagihan tidak ditemukan." }, { status: 404 });
    }
    if (existing.status === "paid") {
      return NextResponse.json({ error: "Tagihan ini sudah dikonfirmasi lunas." }, { status: 409 });
    }

    const { data: blob, error: dlErr } = await admin.storage
      .from("design-assets")
      .download(proofPath);
    if (dlErr || !blob) {
      return NextResponse.json(
        { error: "File bukti pembayaran tidak ditemukan." },
        { status: 400 }
      );
    }

    const bytes = new Uint8Array(await blob.arrayBuffer());
    if (bytes.byteLength === 0 || bytes.byteLength > MAX_FRAME_BYTES || !sniffImageMime(bytes)) {
      await admin.storage
        .from("design-assets")
        .remove([proofPath])
        .catch(() => undefined);
      return NextResponse.json(
        { error: "File bukti harus gambar PNG, JPG, atau WebP valid." },
        { status: 400 }
      );
    }

    const now = new Date().toISOString();
    const { data: invoice, error } = await admin
      .from("payment_invoices")
      .update({
        status: "pending_proof",
        payment_track: "manual",
        selected_method_label: methodLabel,
        proof_path: proofPath,
        proof_note: note,
        rejection_reason: null,
        submitted_by_name: ctx.actor.name,
        submitted_at: now,
      })
      .eq("id", invoiceId)
      .select("*")
      .single();

    if (error) throw error;

    const { data: signed } = await admin.storage
      .from("design-assets")
      .createSignedUrl(proofPath, 3600);

    await admin.from("project_activity").insert({
      project_id: ctx.project.id,
      actor_name: ctx.actor.name,
      action_type: "payment_proof_submitted",
      metadata: { method: methodLabel, title: existing.title },
    });

    await broadcastReviewEvent(ctx.project.share_token, "invoice_updated", { invoice });

    void enqueueOrDispatchNotification({
      projectId: ctx.project.id,
      recipientKind: "owner",
      eventType: "payment_proof_submitted",
      title: `Bukti bayar masuk: ${existing.title}`,
      body: `${ctx.actor.name} mengirim bukti via ${methodLabel}. Buka untuk konfirmasi lunas.`,
      targetPath: `/projects/${ctx.project.id}`,
    }).catch(() => undefined);

    return NextResponse.json({
      invoice: { ...invoice, proof_url: signed?.signedUrl ?? null },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
