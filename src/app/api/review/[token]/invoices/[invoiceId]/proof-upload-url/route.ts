import { randomUUID } from "node:crypto";
import { type NextRequest, NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { assertGuestNotFlooding } from "@/lib/security/input-limits";
import { handleApiError } from "@/lib/supabase/http";
import { requireReviewContext } from "@/lib/supabase/review-http";
import { ALLOWED_UPLOAD_MIME, MAX_FRAME_BYTES, paymentProofPath } from "@/lib/upload/design-upload";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ token: string; invoiceId: string }> }
) {
  try {
    const { token, invoiceId } = await context.params;
    const ctx = await requireReviewContext(token);
    if ("response" in ctx) return ctx.response;

    const body = await req.json().catch(() => null);
    const mime = typeof body?.type === "string" ? body.type.trim().toLowerCase() : "";
    const ext = ALLOWED_UPLOAD_MIME[mime];
    if (!ext) {
      return NextResponse.json(
        { error: "Bukti transfer harus berupa gambar PNG, JPG, atau WebP." },
        { status: 400 }
      );
    }

    const size = typeof body?.size === "number" ? body.size : 0;
    if (!Number.isFinite(size) || size <= 0 || size > MAX_FRAME_BYTES) {
      return NextResponse.json({ error: "Ukuran bukti transfer maksimal 10 MB." }, { status: 400 });
    }

    if (ctx.actor.role === "client" && ctx.actor.guestId) {
      await assertGuestNotFlooding(ctx.project.id, ctx.actor.guestId);
    }

    const admin = createAdminSupabaseClient();
    const { data: invoice } = await admin
      .from("payment_invoices")
      .select("id, status")
      .eq("id", invoiceId)
      .eq("project_id", ctx.project.id)
      .maybeSingle();

    if (!invoice) {
      return NextResponse.json({ error: "Tagihan tidak ditemukan." }, { status: 404 });
    }
    if (invoice.status === "paid") {
      return NextResponse.json({ error: "Tagihan ini sudah lunas." }, { status: 409 });
    }

    const path = paymentProofPath(ctx.project.id, `${invoiceId}-${randomUUID()}`, ext);
    const { data, error } = await admin.storage.from("design-assets").createSignedUploadUrl(path);
    if (error || !data) {
      throw error ?? new Error("Gagal membuat URL upload bukti pembayaran.");
    }

    return NextResponse.json({
      path: data.path ?? path,
      token: data.token,
      mime,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
