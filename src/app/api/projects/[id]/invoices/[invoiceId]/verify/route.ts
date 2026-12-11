import { type NextRequest, NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { broadcastReviewEvent } from "@/lib/supabase/broadcast";
import { enqueueOrDispatchNotification } from "@/lib/notifications/dispatch";
import { formatIdr } from "@/lib/future/contract-quota";
import { handleApiError, requireOwnerProject } from "@/lib/supabase/http";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string; invoiceId: string }> }
) {
  try {
    const { id: projectId, invoiceId } = await context.params;
    const check = await requireOwnerProject(projectId);
    if ("response" in check) return check.response;

    const body = await req.json().catch(() => null);
    const decision =
      body?.decision === "paid" ? "paid" : body?.decision === "rejected" ? "rejected" : null;
    if (!decision) {
      return NextResponse.json(
        { error: "Keputusan verifikasi harus 'paid' atau 'rejected'." },
        { status: 400 }
      );
    }

    const reason =
      typeof body?.reason === "string" && body.reason.trim()
        ? body.reason.trim().slice(0, 300)
        : null;
    if (decision === "rejected" && !reason) {
      return NextResponse.json(
        { error: "Sertakan alasan penolakan agar klien tahu yang perlu diperbaiki." },
        { status: 400 }
      );
    }

    const actorName = check.owner.studioName || check.owner.email || "Desainer";
    const now = new Date().toISOString();
    const admin = createAdminSupabaseClient();

    const { data: invoice, error } = await admin
      .from("payment_invoices")
      .update(
        decision === "paid"
          ? {
              status: "paid",
              paid_at: now,
              verified_by_name: actorName,
              rejection_reason: null,
            }
          : {
              status: "rejected",
              rejection_reason: reason,
              verified_by_name: actorName,
            }
      )
      .eq("id", invoiceId)
      .eq("project_id", projectId)
      .select("*")
      .maybeSingle();

    if (error) throw error;
    if (!invoice) {
      return NextResponse.json({ error: "Tagihan tidak ditemukan." }, { status: 404 });
    }

    await admin.from("project_activity").insert({
      project_id: projectId,
      actor_name: actorName,
      action_type: decision === "paid" ? "payment_confirmed" : "payment_rejected",
      metadata: {
        title: invoice.title,
        amountIdr: Number(invoice.amount_idr) || 0,
      },
    });

    await broadcastReviewEvent(check.project.share_token, "invoice_updated", { invoice });

    void enqueueOrDispatchNotification({
      projectId,
      recipientKind: "client",
      eventType: decision === "paid" ? "payment_confirmed" : "payment_rejected",
      title:
        decision === "paid"
          ? `Pembayaran lunas: ${invoice.title}`
          : `Bukti bayar perlu dicek ulang`,
      body:
        decision === "paid"
          ? `Desainer mengonfirmasi pelunasan ${formatIdr(Number(invoice.amount_idr) || 0)}.`
          : reason || "Silakan unggah ulang bukti transfer yang jelas.",
      targetPath: `/r/${check.project.share_token}`,
    }).catch(() => undefined);

    return NextResponse.json({ invoice });
  } catch (err) {
    return handleApiError(err);
  }
}
