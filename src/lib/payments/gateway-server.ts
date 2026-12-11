import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { PaymentProvider } from "@/lib/domain/types";

export interface GatewayCredentials {
  serverKey: string;
  webhookSecret?: string;
}

export interface CreateCheckoutInput {
  provider: PaymentProvider;
  credentials: GatewayCredentials;
  invoiceId: string;
  reference: string;
  title: string;
  amountIdr: number;
  returnUrl: string;
  webhookUrl: string;
}

function safeEqualHexOrText(a: string, b: string): boolean {
  const bufA = Buffer.from(a.trim(), "utf8");
  const bufB = Buffer.from(b.trim(), "utf8");
  if (bufA.length === 0 || bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

/**
 * Generates an automated checkout/payment link directly on the freelancer's own gateway account
 * (Track 1 BYO Gateway — SignOff holds zero funds).
 */
export async function createGatewayCheckoutLink(
  input: CreateCheckoutInput
): Promise<{ paymentUrl: string; reference: string }> {
  const { provider, credentials, reference, title, amountIdr, returnUrl, webhookUrl } = input;
  const amount = Math.max(1000, Math.round(amountIdr));

  if (provider === "midtrans") {
    const isSandbox = credentials.serverKey.startsWith("SB-");
    const endpoint = isSandbox
      ? "https://app.sandbox.midtrans.com/snap/v1/transactions"
      : "https://app.midtrans.com/snap/v1/transactions";
    const auth = Buffer.from(`${credentials.serverKey}:`).toString("base64");
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        transaction_details: { order_id: reference, gross_amount: amount },
        item_details: [
          { id: input.invoiceId, name: title.slice(0, 50), price: amount, quantity: 1 },
        ],
        callbacks: { finish: returnUrl },
        custom_field1: webhookUrl,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      redirect_url?: string;
      error_messages?: string[];
    };
    if (!res.ok || !data.redirect_url) {
      throw new Error(data.error_messages?.[0] || `Midtrans Snap gagal (${res.status}).`);
    }
    return { paymentUrl: data.redirect_url, reference };
  }

  if (provider === "xendit") {
    const auth = Buffer.from(`${credentials.serverKey}:`).toString("base64");
    const res = await fetch("https://api.xendit.co/v2/invoices", {
      method: "POST",
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        external_id: reference,
        amount,
        currency: "IDR",
        description: title,
        success_redirect_url: returnUrl,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      invoice_url?: string;
      message?: string;
    };
    if (!res.ok || !data.invoice_url) {
      throw new Error(data.message || `Xendit Invoice gagal (${res.status}).`);
    }
    return { paymentUrl: data.invoice_url, reference };
  }

  if (provider === "mayar") {
    const res = await fetch("https://api.mayar.id/hl/v1/payment/create", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${credentials.serverKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: title,
        amount,
        description: `SignOff ${reference}`,
        redirectUrl: returnUrl,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      data?: { link?: string; id?: string };
      messages?: string;
    };
    if (!res.ok || !data.data?.link) {
      throw new Error(data.messages || `Mayar gagal (${res.status}).`);
    }
    return { paymentUrl: data.data.link, reference: data.data.id || reference };
  }

  if (provider === "stripe") {
    const params = new URLSearchParams({
      mode: "payment",
      success_url: returnUrl,
      cancel_url: returnUrl,
      client_reference_id: reference,
      "line_items[0][quantity]": "1",
      "line_items[0][price_data][currency]": "idr",
      "line_items[0][price_data][unit_amount]": String(amount * 100),
      "line_items[0][price_data][product_data][name]": title,
    });
    const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${credentials.serverKey}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: params.toString(),
    });
    const data = (await res.json().catch(() => ({}))) as {
      url?: string;
      error?: { message?: string };
    };
    if (!res.ok || !data.url) {
      throw new Error(data.error?.message || `Stripe Checkout gagal (${res.status}).`);
    }
    return { paymentUrl: data.url, reference };
  }

  throw new Error("Provider gateway pembayaran tidak didukung.");
}

/**
 * Cryptographically verifies Track 1 gateway webhooks and extracts settlement info.
 */
export function verifyGatewayWebhook(params: {
  provider: string;
  credentials: GatewayCredentials;
  rawBody: string;
  headers: Headers;
}): { verified: boolean; settled: boolean; reference: string | null } {
  const { provider, credentials, rawBody, headers } = params;
  let parsed: Record<string, unknown> = {};
  try {
    parsed = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    return { verified: false, settled: false, reference: null };
  }

  if (provider === "midtrans") {
    const orderId = String(parsed.order_id ?? "");
    const statusCode = String(parsed.status_code ?? "");
    const grossAmount = String(parsed.gross_amount ?? "");
    const signatureKey = String(parsed.signature_key ?? "");
    const expected = createHash("sha512")
      .update(`${orderId}${statusCode}${grossAmount}${credentials.serverKey}`)
      .digest("hex");
    if (!safeEqualHexOrText(signatureKey, expected)) {
      return { verified: false, settled: false, reference: null };
    }
    const txStatus = String(parsed.transaction_status ?? "").toLowerCase();
    const settled = txStatus === "settlement" || txStatus === "capture";
    return { verified: true, settled, reference: orderId || null };
  }

  if (provider === "xendit") {
    const token = headers.get("x-callback-token") ?? "";
    const expected = credentials.webhookSecret || credentials.serverKey;
    if (!safeEqualHexOrText(token, expected)) {
      return { verified: false, settled: false, reference: null };
    }
    const status = String(parsed.status ?? "").toUpperCase();
    const settled = status === "PAID" || status === "SETTLED";
    return {
      verified: true,
      settled,
      reference: typeof parsed.external_id === "string" ? parsed.external_id : null,
    };
  }

  if (provider === "mayar") {
    const sig = headers.get("x-mayar-signature") || headers.get("x-callback-token") || "";
    const secret = credentials.webhookSecret || credentials.serverKey;
    const expectedHmac = createHmac("sha256", secret).update(rawBody).digest("hex");
    if (!safeEqualHexOrText(sig, expectedHmac) && !safeEqualHexOrText(sig, secret)) {
      return { verified: false, settled: false, reference: null };
    }
    const event = String(parsed.event ?? parsed.status ?? "").toLowerCase();
    const payloadData = (parsed.data ?? parsed) as Record<string, unknown>;
    const settled =
      event.includes("paid") ||
      event.includes("success") ||
      String(payloadData.status ?? "").toLowerCase() === "paid";
    const ref =
      (typeof payloadData.id === "string" && payloadData.id) ||
      (typeof parsed.reference === "string" && parsed.reference) ||
      null;
    return { verified: true, settled, reference: ref };
  }

  if (provider === "stripe") {
    const header = headers.get("stripe-signature") ?? "";
    const secret = credentials.webhookSecret || credentials.serverKey;
    const parts = Object.fromEntries(
      header.split(",").map((kv) => kv.split("=") as [string, string])
    );
    if (!parts.t || !parts.v1) {
      return { verified: false, settled: false, reference: null };
    }
    const expected = createHmac("sha256", secret).update(`${parts.t}.${rawBody}`).digest("hex");
    if (!safeEqualHexOrText(parts.v1, expected)) {
      return { verified: false, settled: false, reference: null };
    }
    const obj = ((parsed.data as { object?: Record<string, unknown> } | undefined)?.object ??
      {}) as Record<string, unknown>;
    const settled = parsed.type === "checkout.session.completed" && obj.payment_status === "paid";
    return {
      verified: true,
      settled,
      reference: typeof obj.client_reference_id === "string" ? obj.client_reference_id : null,
    };
  }

  return { verified: false, settled: false, reference: null };
}
