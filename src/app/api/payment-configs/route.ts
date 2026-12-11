import { randomUUID } from "node:crypto";
import { type NextRequest, NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { getAuthenticatedOwner } from "@/lib/security/actor";
import { encryptIntegrationConfig } from "@/lib/security/token-cipher";
import { handleApiError } from "@/lib/supabase/http";
import { ALLOWED_UPLOAD_MIME, sniffImageMime } from "@/lib/upload/design-upload";
import type { PaymentProvider, PaymentTrack } from "@/lib/domain/types";

const GATEWAY_PROVIDERS = new Set<PaymentProvider>(["midtrans", "xendit", "mayar", "stripe"]);
const MANUAL_PROVIDERS = new Set<PaymentProvider>(["bank_transfer", "ewallet", "qris"]);

export async function GET() {
  try {
    const owner = await getAuthenticatedOwner();
    if (!owner) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const admin = createAdminSupabaseClient();
    const { data, error } = await admin
      .from("owner_payment_configs")
      .select("id, track, provider, label, account_details, is_active, created_at")
      .eq("owner_id", owner.id)
      .order("created_at", { ascending: false });

    if (error) throw error;
    const rows = (Array.isArray(data) ? data : data ? [data] : []) as {
      id: string;
      track: PaymentTrack;
      provider: PaymentProvider;
      label: string;
      account_details: Record<string, unknown> | null;
      is_active: boolean;
      created_at: string;
    }[];

    const qrisPaths = rows
      .map((r) =>
        typeof r.account_details?.qris_image_path === "string"
          ? r.account_details.qris_image_path
          : null
      )
      .filter((p): p is string => Boolean(p));

    const signedQris = new Map<string, string>();
    if (qrisPaths.length > 0) {
      const { data: signed } = await admin.storage
        .from("design-assets")
        .createSignedUrls(qrisPaths, 3600);
      for (const s of signed ?? []) {
        if (s.path && s.signedUrl) signedQris.set(s.path, s.signedUrl);
      }
    }

    return NextResponse.json({
      configs: rows.map((r) => ({
        ...r,
        qris_url:
          typeof r.account_details?.qris_image_path === "string"
            ? (signedQris.get(r.account_details.qris_image_path) ?? null)
            : null,
      })),
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const owner = await getAuthenticatedOwner();
    if (!owner) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "Payload JSON tidak valid." }, { status: 400 });
    }

    const track = body.track as PaymentTrack;
    const provider = body.provider as PaymentProvider;
    const label = typeof body.label === "string" ? body.label.trim().slice(0, 80) : "";

    if (!label) {
      return NextResponse.json({ error: "Nama opsi pembayaran wajib diisi." }, { status: 400 });
    }

    const admin = createAdminSupabaseClient();

    if (track === "gateway") {
      if (!GATEWAY_PROVIDERS.has(provider)) {
        return NextResponse.json({ error: "Provider gateway tidak valid." }, { status: 400 });
      }
      const serverKey = typeof body.serverKey === "string" ? body.serverKey.trim() : "";
      const webhookSecret =
        typeof body.webhookSecret === "string" ? body.webhookSecret.trim() : undefined;
      if (!serverKey) {
        return NextResponse.json(
          { error: "API / Server Key gateway wajib diisi." },
          { status: 400 }
        );
      }

      const encrypted = encryptIntegrationConfig({ serverKey, webhookSecret });
      const { data, error } = await admin
        .from("owner_payment_configs")
        .insert({
          owner_id: owner.id,
          track: "gateway",
          provider,
          label,
          account_details: {},
          encrypted_credentials: encrypted,
          is_active: true,
        })
        .select("id, track, provider, label, is_active, created_at")
        .single();

      if (error) throw error;
      return NextResponse.json({ config: data }, { status: 201 });
    }

    if (track === "manual") {
      if (!MANUAL_PROVIDERS.has(provider)) {
        return NextResponse.json({ error: "Metode manual tidak valid." }, { status: 400 });
      }
      const accountDetails: Record<string, string> = {};
      if (typeof body.bankName === "string" && body.bankName.trim()) {
        accountDetails.bankName = body.bankName.trim().slice(0, 60);
      }
      if (typeof body.accountNumber === "string" && body.accountNumber.trim()) {
        accountDetails.accountNumber = body.accountNumber.trim().slice(0, 60);
      }
      if (typeof body.accountHolder === "string" && body.accountHolder.trim()) {
        accountDetails.accountHolder = body.accountHolder.trim().slice(0, 80);
      }
      if (typeof body.instructions === "string" && body.instructions.trim()) {
        accountDetails.instructions = body.instructions.trim().slice(0, 300);
      }

      if (typeof body.qrisBase64 === "string" && body.qrisBase64.trim()) {
        const b64 = body.qrisBase64.replace(/^data:[^;]+;base64,/, "").trim();
        const bytes = new Uint8Array(Buffer.from(b64, "base64"));
        const mime = sniffImageMime(bytes);
        const ext = mime ? ALLOWED_UPLOAD_MIME[mime] : null;
        if (!mime || !ext || bytes.byteLength > 2 * 1024 * 1024) {
          return NextResponse.json(
            { error: "Gambar QRIS harus PNG/JPG/WebP valid maksimal 2 MB." },
            { status: 400 }
          );
        }
        const qrisPath = `branding/${owner.id}/qris-${randomUUID()}.${ext}`;
        const { error: upErr } = await admin.storage
          .from("design-assets")
          .upload(qrisPath, bytes, { contentType: mime, upsert: true });
        if (upErr) throw upErr;
        accountDetails.qris_image_path = qrisPath;
      }

      const { data, error } = await admin
        .from("owner_payment_configs")
        .insert({
          owner_id: owner.id,
          track: "manual",
          provider,
          label,
          account_details: accountDetails,
          is_active: true,
        })
        .select("id, track, provider, label, account_details, is_active, created_at")
        .single();

      if (error) throw error;
      return NextResponse.json({ config: data }, { status: 201 });
    }

    return NextResponse.json({ error: "Track harus 'gateway' atau 'manual'." }, { status: 400 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const owner = await getAuthenticatedOwner();
    if (!owner) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const id = new URL(req.url).searchParams.get("id")?.trim() ?? "";
    if (!id) {
      return NextResponse.json({ error: "Parameter id wajib diisi." }, { status: 400 });
    }

    const admin = createAdminSupabaseClient();
    const { error } = await admin
      .from("owner_payment_configs")
      .delete()
      .eq("id", id)
      .eq("owner_id", owner.id);

    if (error) throw error;
    return NextResponse.json({ removed: id });
  } catch (err) {
    return handleApiError(err);
  }
}
