"use client";

import React, { useState } from "react";
import Link from "next/link";
import { CheckCircle2, CreditCard, ExternalLink, Receipt, Upload, X } from "lucide-react";
import { useFocusTrap } from "@/lib/a11y/use-focus-trap";
import { formatIdr } from "@/lib/future/contract-quota";
import { uploadPaymentProofFile } from "@/lib/upload/upload-client";
import type { PaymentInvoiceRecord, PublicPaymentOption } from "@/lib/domain/types";

interface PaymentPanelModalProps {
  open: boolean;
  projectId: string;
  shareToken: string;
  mode: "owner" | "client" | "demo";
  defaultAmountIdr?: number;
  paymentOptions: PublicPaymentOption[];
  invoices: PaymentInvoiceRecord[];
  onClose: () => void;
  onChanged?: () => Promise<void> | void;
  onNotified?: (message: string, tone: "success" | "info" | "error") => void;
}

export function PaymentPanelModal({
  open,
  projectId,
  shareToken,
  mode,
  defaultAmountIdr,
  paymentOptions,
  invoices,
  onClose,
  onChanged,
  onNotified,
}: PaymentPanelModalProps) {
  const modalRef = useFocusTrap<HTMLDivElement>(open, onClose);
  const [busy, setBusy] = useState(false);

  // Owner new invoice form
  const [newTitle, setNewTitle] = useState("Pelunasan Proyek Desain");
  const [newAmount, setNewAmount] = useState(
    defaultAmountIdr && defaultAmountIdr > 0 ? String(defaultAmountIdr) : ""
  );

  // Track 2 client proof upload state per invoice
  const [selectedOptionId, setSelectedOptionId] = useState<string>(paymentOptions[0]?.id ?? "");
  const [proofFiles, setProofFiles] = useState<Record<string, File | null>>({});
  const [proofNotes, setProofNotes] = useState<Record<string, string>>({});
  const [rejectReason, setRejectReason] = useState<Record<string, string>>({});

  if (!open) return null;

  const gatewayOptions = paymentOptions.filter((o) => o.track === "gateway");
  const manualOptions = paymentOptions.filter((o) => o.track === "manual");
  const activeOption =
    paymentOptions.find((o) => o.id === selectedOptionId) ?? paymentOptions[0] ?? null;

  async function handleCreateInvoice(e: React.FormEvent) {
    e.preventDefault();
    const amountIdr = Math.round(Number(newAmount));
    if (!newTitle.trim() || !Number.isFinite(amountIdr) || amountIdr <= 0) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/projects/${projectId}/invoices`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: newTitle.trim(), amountIdr }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        onNotified?.(d.error || "Gagal membuat tagihan.", "error");
        return;
      }
      onNotified?.("Tagihan pembayaran dibuat & dikirim ke klien.", "success");
      await onChanged?.();
    } finally {
      setBusy(false);
    }
  }

  async function handlePayWithGateway(invoiceId: string, configId: string) {
    setBusy(true);
    try {
      const res = await fetch(`/api/review/${shareToken}/invoices/${invoiceId}/pay-link`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ configId }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d.paymentUrl) {
        onNotified?.(d.error || "Gagal membuat link pembayaran gateway.", "error");
        return;
      }
      await onChanged?.();
      window.open(d.paymentUrl, "_blank", "noopener,noreferrer");
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmitManualProof(invoiceId: string) {
    const file = proofFiles[invoiceId];
    const opt = activeOption?.track === "manual" ? activeOption : manualOptions[0];
    if (!file || !opt) return;

    setBusy(true);
    try {
      const proofPath = await uploadPaymentProofFile(shareToken, invoiceId, file);
      const res = await fetch(`/api/review/${shareToken}/invoices/${invoiceId}/submit-proof`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          proofPath,
          methodLabel: opt.label,
          note: (proofNotes[invoiceId] ?? "").trim() || undefined,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        onNotified?.(d.error || "Gagal mengirim bukti pembayaran.", "error");
        return;
      }
      onNotified?.("Bukti transfer terkirim! Desainer telah mendapat notifikasi.", "success");
      await onChanged?.();
    } catch (err) {
      onNotified?.(err instanceof Error ? err.message : "Upload bukti bayar gagal.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function handleOwnerVerify(invoiceId: string, decision: "paid" | "rejected") {
    const reason = (rejectReason[invoiceId] ?? "").trim();
    if (decision === "rejected" && !reason) {
      onNotified?.("Tulis alasan penolakan terlebih dahulu.", "error");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/projects/${projectId}/invoices/${invoiceId}/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision, ...(decision === "rejected" ? { reason } : {}) }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        onNotified?.(d.error || "Gagal memverifikasi pembayaran.", "error");
        return;
      }
      onNotified?.(
        decision === "paid"
          ? "Pembayaran dikonfirmasi Lunas!"
          : "Bukti ditolak, klien diminta unggah ulang.",
        decision === "paid" ? "success" : "info"
      );
      await onChanged?.();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="payment-panel-title"
        ref={modalRef}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[88dvh] w-full max-w-xl overflow-y-auto rounded-lg border border-[#C9C9C0] bg-white p-5 text-[#141414] shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="payment-panel-title" className="flex items-center gap-2 text-base font-bold">
              <Receipt className="h-4 w-4" aria-hidden="true" />
              Pembayaran &amp; Tagihan Proyek
            </h2>
            <p className="mt-0.5 text-xs text-[#52524E]">
              Pembayaran langsung ke akun desainer tanpa escrow (Gateway Otomatis atau Transfer
              Manual).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal pembayaran"
            className="rounded p-1 text-[#787872] hover:bg-[#F3F3EF] hover:text-[#141414]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {mode === "owner" && (
          <form
            onSubmit={handleCreateInvoice}
            className="mt-4 space-y-2 rounded border border-[#DFDFD8] bg-[#FAFAF8] p-3"
          >
            <p className="text-xs font-bold">Buat Tagihan Baru untuk Klien</p>
            <div className="grid gap-2 sm:grid-cols-3">
              <input
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Judul tagihan"
                aria-label="Judul tagihan"
                className="min-h-[36px] rounded border border-[#C9C9C0] bg-white px-2.5 text-xs sm:col-span-2"
              />
              <input
                type="number"
                min={1000}
                value={newAmount}
                onChange={(e) => setNewAmount(e.target.value)}
                placeholder="Nominal IDR"
                aria-label="Nominal tagihan"
                className="font-mono-data min-h-[36px] rounded border border-[#C9C9C0] bg-white px-2.5 text-xs"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Link href="/settings" className="text-[11px] font-semibold text-[#52524E] underline">
                Atur Rekening / Gateway di Pengaturan
              </Link>
              <button
                type="submit"
                disabled={busy || !newTitle.trim() || !newAmount}
                className="min-h-[34px] rounded bg-[#141414] px-3 text-xs font-semibold text-[#F3F3EF] disabled:opacity-40"
              >
                {busy ? "Menyimpan..." : "Buat Tagihan"}
              </button>
            </div>
          </form>
        )}

        <div className="mt-4 space-y-3">
          {invoices.length === 0 ? (
            <p className="rounded border border-[#DFDFD8] p-4 text-center text-xs text-[#787872]">
              Belum ada tagihan pada proyek ini.
            </p>
          ) : (
            invoices.map((inv) => (
              <div
                key={inv.id}
                className="space-y-2.5 rounded border border-[#C9C9C0] p-3.5 text-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-bold">{inv.title}</p>
                    <p className="font-mono-data text-sm font-bold text-[#141414]">
                      {formatIdr(inv.amount_idr)}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                      inv.status === "paid"
                        ? "bg-emerald-100 text-emerald-800"
                        : inv.status === "pending_proof"
                          ? "bg-amber-100 text-amber-800"
                          : inv.status === "rejected"
                            ? "bg-rose-100 text-rose-800"
                            : "bg-slate-100 text-slate-700"
                    }`}
                  >
                    {inv.status === "paid"
                      ? "Lunas"
                      : inv.status === "pending_proof"
                        ? "Bukti Dikirim"
                        : inv.status === "rejected"
                          ? "Bukti Ditolak"
                          : "Belum Dibayar"}
                  </span>
                </div>

                {inv.rejection_reason && (
                  <p className="rounded bg-rose-50 px-2.5 py-1.5 text-[11px] text-rose-800">
                    Alasan ditolak: {inv.rejection_reason}
                  </p>
                )}

                {inv.proof_url && (
                  <div className="space-y-1">
                    <p className="text-[11px] font-semibold text-[#52524E]">
                      Bukti Transfer ({inv.selected_method_label || "Manual"})
                      {inv.submitted_by_name ? ` oleh ${inv.submitted_by_name}` : ""}:
                    </p>
                    <img
                      src={inv.proof_url}
                      alt={`Bukti ${inv.title}`}
                      className="max-h-48 rounded border border-[#DFDFD8] object-contain"
                    />
                    {inv.proof_note && (
                      <p className="text-[11px] text-[#52524E]">Catatan: {inv.proof_note}</p>
                    )}
                  </div>
                )}

                {mode === "owner" && inv.status !== "paid" && (
                  <div className="flex flex-wrap items-center gap-2 border-t border-[#DFDFD8] pt-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleOwnerVerify(inv.id, "paid")}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded bg-emerald-700 px-3 text-xs font-semibold text-white disabled:opacity-40"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Konfirmasi Lunas
                    </button>
                    {inv.status === "pending_proof" && (
                      <>
                        <input
                          value={rejectReason[inv.id] ?? ""}
                          onChange={(e) =>
                            setRejectReason((prev) => ({ ...prev, [inv.id]: e.target.value }))
                          }
                          placeholder="Alasan penolakan (jika ditolak)"
                          className="min-h-[34px] flex-1 rounded border border-[#C9C9C0] px-2 text-[11px]"
                        />
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleOwnerVerify(inv.id, "rejected")}
                          className="min-h-[34px] rounded border border-rose-300 px-2.5 text-[11px] font-semibold text-rose-700 disabled:opacity-40"
                        >
                          Tolak
                        </button>
                      </>
                    )}
                  </div>
                )}

                {mode !== "owner" && inv.status !== "paid" && paymentOptions.length > 0 && (
                  <div className="space-y-2.5 border-t border-[#DFDFD8] pt-2.5">
                    {gatewayOptions.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2">
                        {gatewayOptions.map((g) => (
                          <button
                            key={g.id}
                            type="button"
                            disabled={busy}
                            onClick={() => void handlePayWithGateway(inv.id, g.id)}
                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded bg-[#141414] px-3 text-xs font-semibold text-[#F3F3EF] disabled:opacity-40"
                          >
                            <CreditCard className="h-3.5 w-3.5" />
                            <span>Bayar via {g.label}</span>
                            <ExternalLink className="h-3 w-3" />
                          </button>
                        ))}
                      </div>
                    )}

                    {manualOptions.length > 0 && (
                      <div className="space-y-2 rounded bg-[#FAFAF8] p-2.5">
                        <p className="font-semibold">Transfer Manual / E-Wallet / QRIS:</p>
                        <select
                          aria-label="Pilih metode transfer"
                          value={
                            activeOption?.track === "manual" ? activeOption.id : manualOptions[0].id
                          }
                          onChange={(e) => setSelectedOptionId(e.target.value)}
                          className="w-full rounded border border-[#C9C9C0] bg-white px-2.5 py-1.5 text-xs"
                        >
                          {manualOptions.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.label}
                            </option>
                          ))}
                        </select>

                        {(() => {
                          const mOpt =
                            activeOption?.track === "manual" ? activeOption : manualOptions[0];
                          if (!mOpt) return null;
                          return (
                            <div className="space-y-1 text-[11px] text-[#52524E]">
                              {mOpt.accountDetails.bankName && (
                                <p>
                                  Tujuan:{" "}
                                  <strong className="text-[#141414]">
                                    {mOpt.accountDetails.bankName}{" "}
                                    {mOpt.accountDetails.accountNumber}
                                  </strong>{" "}
                                  {mOpt.accountDetails.accountHolder
                                    ? `a/n ${mOpt.accountDetails.accountHolder}`
                                    : ""}
                                </p>
                              )}
                              {mOpt.accountDetails.instructions && (
                                <p>{mOpt.accountDetails.instructions}</p>
                              )}
                              {mOpt.accountDetails.qrisUrl && (
                                <img
                                  src={mOpt.accountDetails.qrisUrl}
                                  alt="QRIS Pembayaran"
                                  className="h-36 rounded border border-[#DFDFD8] bg-white p-1"
                                />
                              )}
                            </div>
                          );
                        })()}

                        <div className="space-y-1.5 pt-1">
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            aria-label={`Upload bukti ${inv.title}`}
                            onChange={(e) =>
                              setProofFiles((prev) => ({
                                ...prev,
                                [inv.id]: e.target.files?.[0] ?? null,
                              }))
                            }
                            className="block w-full text-[11px]"
                          />
                          <input
                            value={proofNotes[inv.id] ?? ""}
                            onChange={(e) =>
                              setProofNotes((prev) => ({ ...prev, [inv.id]: e.target.value }))
                            }
                            placeholder="Catatan transfer (mis. Dari BCA a/n Budi)"
                            className="min-h-[34px] w-full rounded border border-[#C9C9C0] bg-white px-2.5 text-xs"
                          />
                          <button
                            type="button"
                            disabled={busy || !proofFiles[inv.id]}
                            onClick={() => void handleSubmitManualProof(inv.id)}
                            className="inline-flex min-h-[34px] items-center gap-1.5 rounded bg-[#141414] px-3 text-xs font-semibold text-[#F3F3EF] disabled:opacity-40"
                          >
                            <Upload className="h-3.5 w-3.5" />
                            <span>Kirim Bukti Pembayaran</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
