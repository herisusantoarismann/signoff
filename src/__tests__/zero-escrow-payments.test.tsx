import React from "react";
import { createHash, createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createFakeAdmin, routeDb, type FakeAdmin } from "./helpers/fake-supabase";
import { PaymentConfigsCard } from "@/components/molecules/PaymentConfigsCard";
import { PaymentPanelModal } from "@/components/molecules/PaymentPanelModal";
import { ToastProvider } from "@/components/providers/ToastProvider";

const h = vi.hoisted(() => ({
  fake: null as unknown as FakeAdmin,
  owner: vi.fn(),
  reviewCtx: vi.fn(),
  broadcast: vi.fn(),
  notify: vi.fn(),
  download: vi.fn(),
  upload: vi.fn(),
  remove: vi.fn(),
  createSignedUploadUrl: vi.fn(),
  createSignedUrl: vi.fn(),
  createSignedUrls: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/security/actor", () => ({
  getAuthenticatedOwner: () => h.owner(),
}));
vi.mock("@/lib/supabase/broadcast", () => ({
  broadcastReviewEvent: (...a: unknown[]) => h.broadcast(...a),
}));
vi.mock("@/lib/notifications/dispatch", () => ({
  enqueueOrDispatchNotification: (...a: unknown[]) => h.notify(...a),
}));
vi.mock("@/lib/supabase/review-http", () => ({
  requireReviewContext: (...a: unknown[]) => h.reviewCtx(...a),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminSupabaseClient: () => ({
    ...h.fake.client,
    storage: {
      from: () => ({
        download: h.download,
        upload: h.upload,
        remove: h.remove,
        createSignedUploadUrl: h.createSignedUploadUrl,
        createSignedUrl: h.createSignedUrl,
        createSignedUrls: h.createSignedUrls,
      }),
    },
  }),
}));

import { verifyGatewayWebhook } from "@/lib/payments/gateway-server";
import { encryptIntegrationConfig } from "@/lib/security/token-cipher";
import {
  GET as payConfigGet,
  POST as payConfigPost,
  DELETE as payConfigDelete,
} from "@/app/api/payment-configs/route";
import { POST as createInvoicePost } from "@/app/api/projects/[id]/invoices/route";
import { POST as verifyInvoicePost } from "@/app/api/projects/[id]/invoices/[invoiceId]/verify/route";
import { POST as payLinkPost } from "@/app/api/review/[token]/invoices/[invoiceId]/pay-link/route";
import { POST as proofUrlPost } from "@/app/api/review/[token]/invoices/[invoiceId]/proof-upload-url/route";
import { POST as submitProofPost } from "@/app/api/review/[token]/invoices/[invoiceId]/submit-proof/route";
import { POST as webhookPost } from "@/app/api/webhooks/payments/[configId]/route";

const PROJECT_ID = "11111111-1111-4111-8111-111111111111";
const INVOICE_ID = "22222222-2222-4222-8222-222222222222";
const CONFIG_ID = "33333333-3333-4333-8333-333333333333";
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

describe("Two-Track Zero-Escrow Payments", () => {
  beforeEach(() => {
    process.env.GUEST_SESSION_SECRET = "unit-test-guest-secret-0123456789";
    h.fake = createFakeAdmin();
    h.owner.mockResolvedValue({ id: "owner-1", email: "raka@studio.id", studioName: "Studio" });
    h.broadcast.mockResolvedValue(undefined);
    h.notify.mockResolvedValue({ mode: "instant", pushed: 1, emailed: 0 });
    h.upload.mockResolvedValue({ error: null });
    h.remove.mockResolvedValue({ error: null });
    h.createSignedUploadUrl.mockResolvedValue({
      data: { path: `projects/${PROJECT_ID}/payments/${INVOICE_ID}-abc.png`, token: "tok-up" },
      error: null,
    });
    h.createSignedUrl.mockResolvedValue({
      data: { signedUrl: "https://signed.test/proof.png" },
      error: null,
    });
    h.createSignedUrls.mockResolvedValue({ data: [] });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("cryptographically verifies Midtrans, Xendit, and Stripe webhooks and rejects forged signatures", () => {
    const midSig = createHash("sha512")
      .update("sgo-123200500000.00mid-server-secret")
      .digest("hex");
    expect(
      verifyGatewayWebhook({
        provider: "midtrans",
        credentials: { serverKey: "mid-server-secret" },
        rawBody: JSON.stringify({
          order_id: "sgo-123",
          status_code: "200",
          gross_amount: "500000.00",
          transaction_status: "settlement",
          signature_key: midSig,
        }),
        headers: new Headers(),
      })
    ).toEqual({ verified: true, settled: true, reference: "sgo-123" });

    expect(
      verifyGatewayWebhook({
        provider: "midtrans",
        credentials: { serverKey: "mid-server-secret" },
        rawBody: JSON.stringify({
          order_id: "sgo-123",
          status_code: "200",
          gross_amount: "500000.00",
          transaction_status: "settlement",
          signature_key: "forged-sig",
        }),
        headers: new Headers(),
      }).verified
    ).toBe(false);

    expect(
      verifyGatewayWebhook({
        provider: "xendit",
        credentials: { serverKey: "xnd_1", webhookSecret: "cb-tok-1" },
        rawBody: JSON.stringify({ external_id: "sgo-xnd-1", status: "PAID" }),
        headers: new Headers({ "x-callback-token": "cb-tok-1" }),
      })
    ).toEqual({ verified: true, settled: true, reference: "sgo-xnd-1" });

    const stripePayload = JSON.stringify({
      type: "checkout.session.completed",
      data: { object: { client_reference_id: "sgo-str-1", payment_status: "paid" } },
    });
    const stripeSig = createHmac("sha256", "whsec_test")
      .update(`1700000.${stripePayload}`)
      .digest("hex");
    expect(
      verifyGatewayWebhook({
        provider: "stripe",
        credentials: { serverKey: "sk_test", webhookSecret: "whsec_test" },
        rawBody: stripePayload,
        headers: new Headers({ "stripe-signature": `t=1700000,v1=${stripeSig}` }),
      })
    ).toEqual({ verified: true, settled: true, reference: "sgo-str-1" });
  });

  it("supports Track 1 gateway checkout link + verified webhook auto-paid transition", async () => {
    const encCreds = encryptIntegrationConfig({
      serverKey: "SB-Mid-server-test",
      webhookSecret: "cb-test",
    });

    h.fake.setHandler(
      routeDb({
        owner_payment_configs: {
          data: {
            id: CONFIG_ID,
            owner_id: "owner-1",
            track: "gateway",
            provider: "midtrans",
            label: "Midtrans Personal",
            encrypted_credentials: encCreds,
            is_active: true,
          },
        },
        projects: { data: { id: PROJECT_ID, owner_id: "owner-1", share_token: "tok" } },
        payment_invoices: {
          data: {
            id: INVOICE_ID,
            project_id: PROJECT_ID,
            owner_id: "owner-1",
            title: "Pelunasan Website",
            amount_idr: 1500000,
            status: "paid",
            gateway_reference: "sgo-ref-1",
          },
        },
      })
    );

    const cfgRes = await payConfigPost(
      new NextRequest("http://x/api/payment-configs", {
        method: "POST",
        body: JSON.stringify({
          track: "gateway",
          provider: "midtrans",
          label: "Midtrans Personal",
          serverKey: "SB-Mid-server-test",
        }),
      })
    );
    expect(cfgRes.status).toBe(201);
    expect((await payConfigGet()).status).toBe(200);

    const invRes = await createInvoicePost(
      new NextRequest(`http://x/api/projects/${PROJECT_ID}/invoices`, {
        method: "POST",
        body: JSON.stringify({ title: "Pelunasan Website", amountIdr: 1500000 }),
      }),
      { params: Promise.resolve({ id: PROJECT_ID }) }
    );
    expect(invRes.status).toBe(201);
    expect(h.notify).toHaveBeenCalledWith(
      expect.objectContaining({ eventType: "invoice_created", recipientKind: "client" })
    );

    // Track 1 pay-link calls Midtrans Snap API using decrypted owner server key
    h.reviewCtx.mockResolvedValueOnce({
      project: { id: PROJECT_ID, owner_id: "owner-1", share_token: "tok" },
      actor: { role: "client", name: "Budi", guestId: "guest-1" },
    });
    h.fake.setHandler(
      routeDb({
        owner_payment_configs: {
          data: {
            id: CONFIG_ID,
            owner_id: "owner-1",
            track: "gateway",
            provider: "midtrans",
            label: "Midtrans Personal",
            encrypted_credentials: encCreds,
            is_active: true,
          },
        },
        payment_invoices: {
          data: {
            id: INVOICE_ID,
            project_id: PROJECT_ID,
            title: "Pelunasan Website",
            amount_idr: 1500000,
            status: "unpaid",
          },
        },
      })
    );

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({ redirect_url: "https://app.sandbox.midtrans.com/snap/v2/vt/123" }),
        {
          status: 201,
          headers: { "content-type": "application/json" },
        }
      )
    );
    const linkRes = await payLinkPost(
      new NextRequest(`http://x/api/review/tok/invoices/${INVOICE_ID}/pay-link`, {
        method: "POST",
        body: JSON.stringify({ configId: CONFIG_ID }),
      }),
      { params: Promise.resolve({ token: "tok", invoiceId: INVOICE_ID }) }
    );
    expect(linkRes.status).toBe(200);
    expect((await linkRes.json()).paymentUrl).toBe(
      "https://app.sandbox.midtrans.com/snap/v2/vt/123"
    );
    fetchSpy.mockRestore();

    // Forged webhook returns 401
    const badWebhook = await webhookPost(
      new NextRequest(`http://x/api/webhooks/payments/${CONFIG_ID}`, {
        method: "POST",
        body: JSON.stringify({
          order_id: "sgo-ref-1",
          status_code: "200",
          gross_amount: "1500000.00",
          transaction_status: "settlement",
          signature_key: "bad",
        }),
      }),
      { params: Promise.resolve({ configId: CONFIG_ID }) }
    );
    expect(badWebhook.status).toBe(401);

    // Valid Midtrans webhook marks invoice paid and triggers instant owner notification
    const validSig = createHash("sha512")
      .update("sgo-ref-12001500000.00SB-Mid-server-test")
      .digest("hex");
    const okWebhook = await webhookPost(
      new NextRequest(`http://x/api/webhooks/payments/${CONFIG_ID}`, {
        method: "POST",
        body: JSON.stringify({
          order_id: "sgo-ref-1",
          status_code: "200",
          gross_amount: "1500000.00",
          transaction_status: "settlement",
          signature_key: validSig,
        }),
      }),
      { params: Promise.resolve({ configId: CONFIG_ID }) }
    );
    expect(okWebhook.status).toBe(200);
    expect((await okWebhook.json()).settled).toBe(true);
    expect(h.notify).toHaveBeenCalledWith(
      expect.objectContaining({ eventType: "payment_confirmed", recipientKind: "owner" })
    );

    expect(
      (await payConfigDelete(new NextRequest(`http://x/api/payment-configs?id=${CONFIG_ID}`)))
        .status
    ).toBe(200);
  });

  it("supports Track 2 manual proof magic-byte validation, owner notification, and Konfirmasi Lunas", async () => {
    h.reviewCtx.mockResolvedValue({
      project: { id: PROJECT_ID, owner_id: "owner-1", share_token: "tok" },
      actor: { role: "client", name: "Budi", guestId: "11111111-1111-4111-8111-111111111112" },
    });
    h.fake.setHandler(
      routeDb({
        projects: { data: { id: PROJECT_ID, owner_id: "owner-1", share_token: "tok" } },
        payment_invoices: {
          data: {
            id: INVOICE_ID,
            project_id: PROJECT_ID,
            title: "Pelunasan Desain",
            amount_idr: 2000000,
            status: "pending_proof",
          },
        },
      })
    );

    const urlRes = await proofUrlPost(
      new NextRequest(`http://x/api/review/tok/invoices/${INVOICE_ID}/proof-upload-url`, {
        method: "POST",
        body: JSON.stringify({ type: "image/png", size: 12000 }),
      }),
      { params: Promise.resolve({ token: "tok", invoiceId: INVOICE_ID }) }
    );
    expect(urlRes.status).toBe(200);

    // Reject forged SVG proof & clean up Storage object
    h.download.mockResolvedValueOnce({
      data: { arrayBuffer: async () => new Uint8Array([0x3c, 0x73, 0x76, 0x67]).buffer },
      error: null,
    });
    const forgedRes = await submitProofPost(
      new NextRequest(`http://x/api/review/tok/invoices/${INVOICE_ID}/submit-proof`, {
        method: "POST",
        body: JSON.stringify({
          proofPath: `projects/${PROJECT_ID}/payments/${INVOICE_ID}-forged.png`,
          methodLabel: "BCA 1234",
        }),
      }),
      { params: Promise.resolve({ token: "tok", invoiceId: INVOICE_ID }) }
    );
    expect(forgedRes.status).toBe(400);
    expect(h.remove).toHaveBeenCalledWith([
      `projects/${PROJECT_ID}/payments/${INVOICE_ID}-forged.png`,
    ]);

    // Valid PNG proof triggers payment_proof_submitted notification to owner
    h.download.mockResolvedValueOnce({
      data: { arrayBuffer: async () => PNG.buffer },
      error: null,
    });
    const okProofRes = await submitProofPost(
      new NextRequest(`http://x/api/review/tok/invoices/${INVOICE_ID}/submit-proof`, {
        method: "POST",
        body: JSON.stringify({
          proofPath: `projects/${PROJECT_ID}/payments/${INVOICE_ID}-valid.png`,
          methodLabel: "BCA 1234",
          note: "Transfer a/n Budi",
        }),
      }),
      { params: Promise.resolve({ token: "tok", invoiceId: INVOICE_ID }) }
    );
    expect(okProofRes.status).toBe(200);
    expect(h.notify).toHaveBeenCalledWith(
      expect.objectContaining({ eventType: "payment_proof_submitted", recipientKind: "owner" })
    );

    // Owner confirms paid
    const verifyRes = await verifyInvoicePost(
      new NextRequest(`http://x/api/projects/${PROJECT_ID}/invoices/${INVOICE_ID}/verify`, {
        method: "POST",
        body: JSON.stringify({ decision: "paid" }),
      }),
      { params: Promise.resolve({ id: PROJECT_ID, invoiceId: INVOICE_ID }) }
    );
    expect(verifyRes.status).toBe(200);
    expect(h.notify).toHaveBeenCalledWith(
      expect.objectContaining({ eventType: "payment_confirmed", recipientKind: "client" })
    );
  });

  it("PaymentConfigsCard & PaymentPanelModal render Track 1/2 settings and invoice confirmation UI cleanly", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ configs: [] }), {
          status: 200,
          headers: { "content-type": "application/json" },
        })
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            config: {
              id: CONFIG_ID,
              track: "manual",
              provider: "bank_transfer",
              label: "BCA Raka",
            },
          }),
          { status: 201, headers: { "content-type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            configs: [
              { id: CONFIG_ID, track: "manual", provider: "bank_transfer", label: "BCA Raka" },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      );

    render(<PaymentConfigsCard />);
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Kelola Pembayaran" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/payment-configs"));

    fireEvent.change(screen.getByLabelText("Label metode pembayaran"), {
      target: { value: "BCA Raka" },
    });
    fireEvent.change(screen.getByLabelText("Nomor rekening"), { target: { value: "12345678" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan Metode Pembayaran" }));
    await waitFor(() => expect(screen.getByText("BCA Raka")).toBeInTheDocument());

    // Now test owner confirmation in PaymentPanelModal
    const verifySpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ invoice: { id: INVOICE_ID, status: "paid" } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })
    );
    const onChanged = vi.fn(async () => undefined);
    render(
      <ToastProvider>
        <PaymentPanelModal
          open={true}
          projectId={PROJECT_ID}
          shareToken="tok"
          mode="owner"
          paymentOptions={[]}
          invoices={[
            {
              id: INVOICE_ID,
              project_id: PROJECT_ID,
              change_order_id: null,
              title: "DP 50% Desain",
              amount_idr: 2500000,
              status: "pending_proof",
              payment_track: "manual",
              gateway_provider: null,
              payment_url: null,
              selected_method_label: "BCA Raka",
              proof_path: "projects/1/payments/p.png",
              proof_url: "https://signed.test/proof.png",
              proof_note: "Dari BCA Budi",
              rejection_reason: null,
              submitted_by_name: "Budi",
              submitted_at: "2026-12-11T00:00:00Z",
              paid_at: null,
              verified_by_name: null,
              created_at: "2026-12-11T00:00:00Z",
            },
          ]}
          onClose={vi.fn()}
          onChanged={onChanged}
        />
      </ToastProvider>
    );

    expect(screen.getByAltText("Bukti DP 50% Desain")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Konfirmasi Lunas/ }));
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
    expect(verifySpy).toHaveBeenCalledWith(
      `/api/projects/${PROJECT_ID}/invoices/${INVOICE_ID}/verify`,
      expect.objectContaining({ method: "POST" })
    );
  });
});
