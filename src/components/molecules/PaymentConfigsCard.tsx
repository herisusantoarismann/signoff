"use client";

import React, { useState } from "react";
import { ChevronDown, ChevronUp, CreditCard, Trash2 } from "lucide-react";
import type { PaymentProvider, PaymentTrack } from "@/lib/domain/types";

interface PaymentConfigSummary {
  id: string;
  track: PaymentTrack;
  provider: PaymentProvider;
  label: string;
  account_details?: Record<string, unknown> | null;
  qris_url?: string | null;
}

export function PaymentConfigsCard() {
  const [expanded, setExpanded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [configs, setConfigs] = useState<PaymentConfigSummary[]>([]);

  const [track, setTrack] = useState<PaymentTrack>("manual");
  const [provider, setProvider] = useState<PaymentProvider>("bank_transfer");
  const [label, setLabel] = useState("");
  const [bankName, setBankName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [accountHolder, setAccountHolder] = useState("");
  const [instructions, setInstructions] = useState("");
  const [qrisBase64, setQrisBase64] = useState<string | null>(null);
  const [serverKey, setServerKey] = useState("");
  const [webhookSecret, setWebhookSecret] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  async function loadConfigs() {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/payment-configs");
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data.error || "Gagal memuat opsi pembayaran.");
        return;
      }
      setConfigs(data.configs ?? []);
    } finally {
      setLoading(false);
    }
  }

  function handleToggle() {
    const next = !expanded;
    setExpanded(next);
    if (next && configs.length === 0) {
      void loadConfigs();
    }
  }

  function handleSwitchTrack(nextTrack: PaymentTrack) {
    setTrack(nextTrack);
    setProvider(nextTrack === "gateway" ? "midtrans" : "bank_transfer");
    setErrorMsg(null);
    setStatusMsg(null);
  }

  function handleQrisUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") setQrisBase64(reader.result);
    };
    reader.readAsDataURL(file);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const payload =
        track === "gateway"
          ? { track, provider, label: label.trim(), serverKey, webhookSecret }
          : {
              track,
              provider,
              label: label.trim(),
              bankName,
              accountNumber,
              accountHolder,
              instructions,
              ...(qrisBase64 ? { qrisBase64 } : {}),
            };
      const res = await fetch("/api/payment-configs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data.error || "Gagal menyimpan metode pembayaran.");
        return;
      }
      setLabel("");
      setServerKey("");
      setWebhookSecret("");
      setBankName("");
      setAccountNumber("");
      setAccountHolder("");
      setInstructions("");
      setQrisBase64(null);
      setStatusMsg("Opsi pembayaran berhasil disimpan.");
      await loadConfigs();
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(id: string) {
    setBusy(true);
    try {
      const res = await fetch(`/api/payment-configs?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (res.ok) setConfigs((prev) => prev.filter((c) => c.id !== id));
    } finally {
      setBusy(false);
    }
  }

  const origin = typeof window !== "undefined" ? window.location.origin : "https://signoff.id";

  return (
    <div className="rounded-lg border border-[#C9C9C0] bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold">
            <CreditCard className="h-4 w-4" aria-hidden="true" />
            Pembayaran Zero-Escrow (2 Track)
          </h2>
          <p className="mt-1 text-xs text-[#52524E]">
            Dana klien langsung ke akun Anda — Track 1 (BYO Gateway + Webhook) &amp; Track 2
            (Transfer Bank / E-Wallet / QRIS + Bukti Bayar).
          </p>
        </div>
        <button
          type="button"
          onClick={handleToggle}
          aria-expanded={expanded}
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded border border-[#C9C9C0] px-3 text-xs font-semibold hover:border-[#141414]"
        >
          <span>{expanded ? "Tutup" : "Kelola Pembayaran"}</span>
          {expanded ? (
            <ChevronUp className="h-3.5 w-3.5" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" />
          )}
        </button>
      </div>

      {expanded && (
        <div className="mt-4 space-y-4 border-t border-[#DFDFD8] pt-4">
          {loading ? (
            <p className="text-xs text-[#787872]">Memuat metode pembayaran...</p>
          ) : configs.length === 0 ? (
            <p className="text-xs text-[#787872]">Belum ada metode pembayaran aktif.</p>
          ) : (
            <div className="space-y-2">
              {configs.map((c) => (
                <div
                  key={c.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#DFDFD8] bg-[#FAFAF8] px-3 py-2 text-xs"
                >
                  <div>
                    <p className="font-semibold">
                      {c.label}{" "}
                      <span className="rounded border border-[#C9C9C0] bg-white px-1.5 py-0.5 text-[10px] uppercase">
                        {c.track === "gateway"
                          ? `Track 1 · ${c.provider}`
                          : `Track 2 · ${c.provider}`}
                      </span>
                    </p>
                    {c.track === "gateway" && (
                      <p className="font-mono-data mt-0.5 text-[10px] text-[#52524E]">
                        Webhook URL: {origin}/api/webhooks/payments/{c.id}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleDelete(c.id)}
                    aria-label={`Hapus metode ${c.label}`}
                    className="inline-flex items-center gap-1 font-semibold text-rose-700 hover:underline disabled:opacity-40"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Hapus
                  </button>
                </div>
              ))}
            </div>
          )}

          <form onSubmit={handleSave} className="space-y-3 rounded border border-[#DFDFD8] p-3">
            <div className="flex gap-1.5">
              <button
                type="button"
                aria-pressed={track === "manual"}
                onClick={() => handleSwitchTrack("manual")}
                className={`min-h-[32px] rounded px-3 text-xs font-semibold ${
                  track === "manual"
                    ? "bg-[#141414] text-[#F3F3EF]"
                    : "border border-[#C9C9C0] bg-white text-[#52524E]"
                }`}
              >
                Track 2 · Transfer / E-Wallet / QRIS
              </button>
              <button
                type="button"
                aria-pressed={track === "gateway"}
                onClick={() => handleSwitchTrack("gateway")}
                className={`min-h-[32px] rounded px-3 text-xs font-semibold ${
                  track === "gateway"
                    ? "bg-[#141414] text-[#F3F3EF]"
                    : "border border-[#C9C9C0] bg-white text-[#52524E]"
                }`}
              >
                Track 1 · Gateway + Webhook
              </button>
            </div>

            <div className="grid gap-2 sm:grid-cols-2">
              <select
                aria-label="Provider pembayaran"
                value={provider}
                onChange={(e) => setProvider(e.target.value as PaymentProvider)}
                className="min-h-[38px] rounded border border-[#C9C9C0] bg-white px-2.5 text-xs"
              >
                {track === "manual" ? (
                  <>
                    <option value="bank_transfer">Transfer Bank</option>
                    <option value="ewallet">E-Wallet (GoPay/OVO/Dana)</option>
                    <option value="qris">QRIS Statis</option>
                  </>
                ) : (
                  <>
                    <option value="midtrans">Midtrans (Personal/Bisnis)</option>
                    <option value="xendit">Xendit</option>
                    <option value="mayar">Mayar</option>
                    <option value="stripe">Stripe</option>
                  </>
                )}
              </select>

              <input
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder={
                  track === "gateway"
                    ? "Label (mis. Midtrans Raka Studio)"
                    : "Label (mis. BCA 1234567 a/n Raka)"
                }
                aria-label="Label metode pembayaran"
                className="min-h-[38px] rounded border border-[#C9C9C0] px-3 text-xs"
              />
            </div>

            {track === "manual" ? (
              <div className="grid gap-2 sm:grid-cols-2">
                <input
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  placeholder="Bank / E-Wallet (mis. BCA / GoPay)"
                  aria-label="Nama bank atau e-wallet"
                  className="min-h-[38px] rounded border border-[#C9C9C0] px-3 text-xs"
                />
                <input
                  value={accountNumber}
                  onChange={(e) => setAccountNumber(e.target.value)}
                  placeholder="Nomor Rekening / HP"
                  aria-label="Nomor rekening"
                  className="min-h-[38px] rounded border border-[#C9C9C0] px-3 text-xs"
                />
                <input
                  value={accountHolder}
                  onChange={(e) => setAccountHolder(e.target.value)}
                  placeholder="Atas Nama"
                  aria-label="Atas nama rekening"
                  className="min-h-[38px] rounded border border-[#C9C9C0] px-3 text-xs"
                />
                <input
                  value={instructions}
                  onChange={(e) => setInstructions(e.target.value)}
                  placeholder="Catatan tambahan (opsional)"
                  aria-label="Instruksi pembayaran"
                  className="min-h-[38px] rounded border border-[#C9C9C0] px-3 text-xs"
                />
                {provider === "qris" && (
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-[#52524E]">
                      Upload Gambar QRIS Statis (PNG/JPG/WebP)
                    </label>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      aria-label="Upload QRIS"
                      onChange={handleQrisUpload}
                      className="mt-1 text-xs"
                    />
                  </div>
                )}
              </div>
            ) : (
              <div className="grid gap-2">
                <input
                  type="password"
                  value={serverKey}
                  onChange={(e) => setServerKey(e.target.value)}
                  placeholder="Server Key / Secret API Key (terenkripsi AES-256-GCM)"
                  aria-label="Gateway Server Key"
                  className="min-h-[38px] rounded border border-[#C9C9C0] px-3 text-xs"
                />
                <input
                  type="password"
                  value={webhookSecret}
                  onChange={(e) => setWebhookSecret(e.target.value)}
                  placeholder="Webhook Verification Secret / Callback Token (opsional untuk Midtrans)"
                  aria-label="Gateway Webhook Secret"
                  className="min-h-[38px] rounded border border-[#C9C9C0] px-3 text-xs"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={busy || !label.trim()}
              className="min-h-[36px] rounded bg-[#141414] px-4 text-xs font-semibold text-[#F3F3EF] hover:bg-neutral-800 disabled:opacity-40"
            >
              {busy ? "Menyimpan..." : "Simpan Metode Pembayaran"}
            </button>
          </form>

          {errorMsg && <p className="text-xs font-medium text-rose-700">{errorMsg}</p>}
          {statusMsg && <p className="text-xs font-medium text-emerald-700">{statusMsg}</p>}
        </div>
      )}
    </div>
  );
}
