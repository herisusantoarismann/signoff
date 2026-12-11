import { type NextRequest, NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { broadcastReviewEvent } from "@/lib/supabase/broadcast";
import { createGatewayCheckoutLink, type GatewayCredentials } from "@/lib/payments/gateway-server";
import { decryptIntegrationConfig } from "@/lib/security/token-cipher";
import { handleApiError } from "@/lib/supabase/http";
import { requireReviewContext } from "@/lib/supabase/review-http";
import type { PaymentProvider } from "@/lib/domain/types";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ token: string; invoiceId: string }> }
) {
  try {
    const { token, invoiceId } = await context.params;
    const ctx = await requireReviewContext(token);
    if ("response" in ctx) return ctx.response;

    const body = await req.json().catch(() => null);
    const configId = typeof body?.configId === "string" ? body.configId.trim() : "";
    if (!configId) {
      return NextResponse.json({ error: "Pilih metode gateway pembayaran." }, { status: 400 });
    }

    const admin = createAdminSupabaseClient();
    const [{ data: invoice }, { data: config }] = await Promise.all([
      admin
        .from("payment_invoices")
        .select("*")
        .eq("id", invoiceId)
        .eq("project_id", ctx.project.id)
        .maybeSingle(),
      admin
        .from("owner_payment_configs")
        .select("id, owner_id, track, provider, label, encrypted_credentials, is_active")
        .eq("id", configId)
        .eq("owner_id", ctx.project.owner_id)
        .eq("track", "gateway")
        .eq("is_active", true)
        .maybeSingle(),
    ]);

    if (!invoice) {
      return NextResponse.json({ error: "Tagihan tidak ditemukan." }, { status: 404 });
    }
    if (invoice.status === "paid") {
      return NextResponse.json({ error: "Tagihan ini sudah lunas." }, { status: 409 });
    }
    if (!config?.encrypted_credentials) {
      return NextResponse.json({ error: "Metode gateway tidak tersedia." }, { status: 400 });
    }

    const credentials = decryptIntegrationConfig<GatewayCredentials & Record<string, unknown>>(
      config.encrypted_credentials
    );
    const origin =
      process.env.NEXT_PUBLIC_APP_URL?.trim() || new URL(req.url).origin || "https://signoff.id";
    const reference = `sgo-${invoiceId.slice(0, 8)}-${Date.now().toString(36)}`;

    const checkout = await createGatewayCheckoutLink({
      provider: config.provider as PaymentProvider,
      credentials,
      invoiceId,
      reference,
      title: invoice.title,
      amountIdr: Number(invoice.amount_idr) || 0,
      returnUrl: `${origin}/r/${ctx.project.share_token}`,
      webhookUrl: `${origin}/api/webhooks/payments/${config.id}`,
    });

    const { data: updated, error } = await admin
      .from("payment_invoices")
      .update({
        payment_track: "gateway",
        gateway_provider: config.provider,
        gateway_reference: checkout.reference,
        payment_url: checkout.paymentUrl,
        selected_method_label: config.label,
      })
      .eq("id", invoiceId)
      .select("*")
      .single();

    if (error) throw error;

    await admin.from("project_activity").insert({
      project_id: ctx.project.id,
      actor_name: ctx.actor.name,
      action_type: "payment_link_generated",
      metadata: { provider: config.provider, title: invoice.title },
    });

    await broadcastReviewEvent(ctx.project.share_token, "invoice_updated", { invoice: updated });

    return NextResponse.json({ paymentUrl: checkout.paymentUrl, invoice: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
