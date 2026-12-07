"use client";

import React, { useEffect, useState } from "react";
import { X } from "lucide-react";
import { InlineError } from "@/components/atoms/InlineError";
import { useFocusTrap } from "@/lib/a11y/use-focus-trap";
import { sanitizeChangeOrderInput } from "@/lib/future/change-orders";
import type { ChangeOrderKind, PinRecord } from "@/lib/domain/types";

export interface ProposeChangeOrderInput {
  kind: ChangeOrderKind;
  title: string;
  amountIdr: number;
  extraRounds?: number;
  pinId?: string | null;
}

export type ChangeOrderModalTarget =
  | { kind: "out_of_scope_pin"; pin: PinRecord }
  | { kind: "extra_round"; defaultAmountIdr?: number | null };

interface ChangeOrderModalProps {
  open: boolean;
  target: ChangeOrderModalTarget | null;
  busy?: boolean;
  onConfirm: (input: ProposeChangeOrderInput) => Promise<void> | void;
  onClose: () => void;
}

/**
 * Modal for the designer/owner to propose a paid Change Order (Out of Scope pin or extra revision round).
 */
export function ChangeOrderModal({
  open,
  target,
  busy = false,
  onConfirm,
  onClose,
}: ChangeOrderModalProps) {
  const [title, setTitle] = useState("");
  const [amountIdr, setAmountIdr] = useState("");
  const [extraRounds, setExtraRounds] = useState("1");
  const [error, setError] = useState<string | null>(null);

  const trapRef = useFocusTrap<HTMLFormElement>(open, onClose);

  useEffect(() => {
    if (!open || !target) return;
    setError(null);
    if (target.kind === "out_of_scope_pin") {
      setTitle(`Revisi di luar scope (Pin #${target.pin.pin_number})`);
      setAmountIdr("");
      setExtraRounds("0");
    } else {
      setTitle("Tambahan putaran revisi (+1 ronde)");
      setAmountIdr(
        target.defaultAmountIdr !== undefined && target.defaultAmountIdr !== null
          ? String(target.defaultAmountIdr)
          : ""
      );
      setExtraRounds("1");
    }
  }, [open, target]);

  if (!open || !target) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!target) return;
    setError(null);

    try {
      const sanitized = sanitizeChangeOrderInput({
        kind: target.kind,
        title,
        amountIdr,
        extraRounds: target.kind === "extra_round" ? extraRounds : 0,
        pinId: target.kind === "out_of_scope_pin" ? target.pin.id : null,
      });

      await onConfirm({
        kind: sanitized.kind,
        title: sanitized.title,
        amountIdr: sanitized.amountIdr,
        extraRounds: sanitized.extraRounds,
        pinId: sanitized.pinId,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Pengajuan biaya tambahan tidak valid.");
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4"
      onClick={onClose}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-label="Ajukan biaya tambahan"
        ref={trapRef}
        tabIndex={-1}
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-lg border border-[#C9C9C0] bg-white p-5 text-[#141414] shadow-xl"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-bold">
            {target.kind === "out_of_scope_pin"
              ? `Ajukan Biaya Tambahan · Pin #${target.pin.pin_number}`
              : "Ajukan Tambahan Putaran Revisi"}
          </h2>
          <button
            type="button"
            aria-label="Tutup"
            onClick={onClose}
            className="rounded p-1 text-[#52524E] hover:bg-[#F3F3EF]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-1 text-xs text-[#52524E]">
          {target.kind === "out_of_scope_pin"
            ? "Klien perlu menyetujui biaya tambahan ini agar tercatat sebagai addendum kontrak."
            : "Jika klien menyetujui, nilai kontrak dan kuota revisi akan bertambah otomatis."}
        </p>

        {error && <InlineError className="mt-3">{error}</InlineError>}

        <div className="mt-4 space-y-3">
          <div>
            <label htmlFor="co-title" className="block text-xs font-semibold">
              Deskripsi pekerjaan / addendum *
            </label>
            <input
              id="co-title"
              autoFocus
              maxLength={160}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="mt-1 min-h-[40px] w-full rounded border border-[#C9C9C0] px-3 text-sm"
            />
          </div>

          <div
            className={`grid gap-3 ${target.kind === "extra_round" ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1"}`}
          >
            <div>
              <label htmlFor="co-amount" className="block text-xs font-semibold">
                Biaya tambahan (Rp) *
              </label>
              <input
                id="co-amount"
                inputMode="numeric"
                value={amountIdr}
                onChange={(e) => setAmountIdr(e.target.value.replace(/\D/g, "").slice(0, 12))}
                placeholder="Misal: 1500000"
                className="font-mono-data mt-1 min-h-[40px] w-full rounded border border-[#C9C9C0] px-3 text-sm"
              />
            </div>

            {target.kind === "extra_round" && (
              <div>
                <label htmlFor="co-extra-rounds" className="block text-xs font-semibold">
                  Tambah kuota (putaran) *
                </label>
                <input
                  id="co-extra-rounds"
                  inputMode="numeric"
                  value={extraRounds}
                  onChange={(e) => setExtraRounds(e.target.value.replace(/\D/g, "").slice(0, 2))}
                  placeholder="1"
                  className="font-mono-data mt-1 min-h-[40px] w-full rounded border border-[#C9C9C0] px-3 text-sm"
                />
              </div>
            )}
          </div>
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="min-h-[40px] rounded border border-[#C9C9C0] px-4 text-sm font-semibold"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={busy || !title.trim() || !amountIdr.trim()}
            className="min-h-[40px] rounded bg-[#141414] px-4 text-sm font-semibold text-[#F3F3EF] disabled:opacity-45"
          >
            {busy ? "Mengirim..." : "Kirim ke Klien"}
          </button>
        </div>
      </form>
    </div>
  );
}
