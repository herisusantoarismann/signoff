import { type NextRequest, NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { broadcastReviewEvent } from "@/lib/supabase/broadcast";
import { enqueueOrDispatchNotification } from "@/lib/notifications/dispatch";
import { verifyGatewayWebhook, type GatewayCredentials } from "@/lib/payments/gateway-server";
import { decryptIntegrationConfig } from "@/lib/security/token-cipher";
import { formatIdr } from "@/lib/future/contract-quota";
import { handleApiError } from "@/lib/supabase/http";

export async function POST(req: NextRequest, context: { params: Promise<{ configId: string }> }) {
  try {
    const { configId } = await context.params;
    const rawBody = await req.text();

    const admin = createAdminSupabaseClient();
    const { data: config } = await admin
      .from("owner_payment_configs")
      .select("id, owner_id, provider, encrypted_credentials, track")
      .eq("id", configId)
      .eq("track", "gateway")
      .maybeSingle();

    if (!config?.encrypted_credentials) {
      return NextResponse.json({ error: "Konfigurasi webhook tidak ditemukan." }, { status: 404 });
    }

    const credentials = decryptIntegrationConfig<GatewayCredentials & Record<string, unknown>>(
      config.encrypted_credentials
    );

    const check = verifyGatewayWebhook({
      provider: config.provider,
      credentials,
      rawBody,
      headers: req.headers,
    });

    if (!check.verified) {
      return NextResponse.json({ error: "Signature webhook tidak valid." }, { status: 401 });
    }
    if (!check.settled || !check.reference) {
      return NextResponse.json({ received: true, settled: false });
    }

    const now = new Date().toISOString();
    const { data: invoice, error } = await admin
      .from("payment_invoices")
      .update({
        status: "paid",
        paid_at: now,
        verified_by_name: `Webhook ${config.provider}`,
      })
      .eq("gateway_reference", check.reference)
      .eq("owner_id", config.owner_id)
      .neq("status", "paid")
      .select("*")
      .maybeSingle();

    if (error) throw error;
    if (!invoice) {
      return NextResponse.json({ received: true, settled: true, updated: false });
    }

    const { data: project } = await admin
      .from("projects")
      .select("id, share_token")
      .eq("id", invoice.project_id)
      .maybeSingle();

    await admin.from("project_activity").insert({
      project_id: invoice.project_id,
      actor_name: `Gateway (${config.provider})`,
      action_type: "payment_confirmed",
      metadata: {
        title: invoice.title,
        amountIdr: Number(invoice.amount_idr) || 0,
      },
    });

    if (project?.share_token) {
      await broadcastReviewEvent(project.share_token, "invoice_updated", { invoice });
    }

    void enqueueOrDispatchNotification({
      projectId: invoice.project_id,
      recipientKind: "owner",
      eventType: "payment_confirmed",
      title: `Pembayaran otomatis masuk: ${invoice.title}`,
      body: `${formatIdr(Number(invoice.amount_idr) || 0)} terverifikasi via ${config.provider}.`,
      targetPath: `/projects/${invoice.project_id}`,
    }).catch(() => undefined);

    return NextResponse.json({ received: true, settled: true, invoiceId: invoice.id });
  } catch (err) {
    return handleApiError(err);
  }
}
