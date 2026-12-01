"use client";

import React, { useEffect, useState } from "react";
import { confirmNameMatches } from "@/lib/utils/names";
import { useFocusTrap } from "@/lib/a11y/use-focus-trap";

interface ApprovalDialogProps {
  open: boolean;
  versionLabel: string;
  actorName: string;
  unsentDraftCount: number;
  /** Frames in the version being approved. */
  frameCount: number;
  /** Submitted pins on this version that are still Open. */
  openPinCount: number;
  busy?: boolean;
  onConfirm: (confirmName: string) => Promise<void> | void;
  onSendDraftsFirst?: () => Promise<void> | void;
  onClose: () => void;
}

export function ApprovalDialog({
  open,
  versionLabel,
  actorName,
  unsentDraftCount,
  frameCount,
  openPinCount,
  busy = false,
  onConfirm,
  onSendDraftsFirst,
  onClose,
}: ApprovalDialogProps) {
  const [confirmName, setConfirmName] = useState("");
  const [agreed, setAgreed] = useState(false);

  // Esc closes; a stray tap on the backdrop does not (it used to discard the typed name).
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, busy, onClose]);

  const trapRef = useFocusTrap<HTMLDivElement>(open);
  if (!open) return null;

  const nameMatches = confirmNameMatches(confirmName, actorName);
  const canSubmit = nameMatches && agreed && !busy;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/70 sm:items-center sm:p-4">
      <div
        role="dialog"
        ref={trapRef}
        tabIndex={-1}
        aria-modal="true"
        aria-labelledby="approval-dialog-title"
        className="max-h-[92dvh] w-full overflow-y-auto rounded-t-xl border border-[#C9C9C0] bg-white p-5 pb-[max(20px,env(safe-area-inset-bottom))] text-[#141414] shadow-xl sm:max-w-md sm:rounded-lg sm:pb-5"
      >
        <h2 id="approval-dialog-title" className="text-lg font-bold">
          Approve versi <span className="font-mono-data">{versionLabel}</span>
        </h2>

        <dl className="mt-3 grid grid-cols-3 border border-[#141414] text-center">
          <div className="border-r border-[#141414] px-2 py-2">
            <dt className="text-[11px] text-[#52524E]">Versi</dt>
            <dd className="font-mono-data text-base font-bold">{versionLabel}</dd>
          </div>
          <div className="border-r border-[#141414] px-2 py-2">
            <dt className="text-[11px] text-[#52524E]">Frame</dt>
            <dd className="font-mono-data text-base font-bold">{frameCount}</dd>
          </div>
          <div className="px-2 py-2">
            <dt className="text-[11px] text-[#52524E]">Pin Open</dt>
            <dd className="font-mono-data text-base font-bold">{openPinCount}</dd>
          </div>
        </dl>

        <p className="mt-3 text-sm text-[#52524E]">
          Setelah disetujui, <strong className="text-[#141414]">{versionLabel} dikunci</strong>:
          tidak bisa ditambah pin atau diubah lagi. Nama dan waktu persetujuan kamu dicatat sebagai
          bukti ACC. Perubahan berikutnya dikerjakan di versi baru.
        </p>

        {openPinCount > 0 && (
          <p className="mt-3 rounded border border-[#141414] p-3 text-sm">
            Masih ada <strong>{openPinCount} pin Open</strong> di versi ini. Kalau kamu approve
            sekarang, pin itu ikut terkunci apa adanya.
          </p>
        )}

        {unsentDraftCount > 0 && (
          <div className="mt-3 rounded border border-[#141414] bg-[#F3F3EF] p-3 text-sm">
            <p className="font-semibold">
              Kamu punya {unsentDraftCount} feedback yang belum dikirim.
            </p>
            {onSendDraftsFirst && (
              <button
                type="button"
                onClick={onSendDraftsFirst}
                className="mt-1 min-h-[44px] font-semibold underline underline-offset-4 sm:min-h-0"
              >
                Kirim feedback dulu
              </button>
            )}
          </div>
        )}

        <div className="mt-4">
          <label htmlFor="approval-confirm-name" className="block text-sm font-semibold">
            Ketik nama kamu: <span className="font-mono-data">{actorName}</span>
          </label>
          <input
            id="approval-confirm-name"
            value={confirmName}
            autoComplete="off"
            onChange={(e) => setConfirmName(e.target.value)}
            className="mt-1.5 min-h-[44px] w-full rounded border border-[#C9C9C0] px-3 text-base focus:border-[#141414] focus:outline-none sm:text-sm"
          />
          {confirmName.trim().length > 0 && !nameMatches && (
            <p className="mt-1 text-xs font-medium text-[#141414]">
              Belum sama dengan &ldquo;{actorName}&rdquo;. Huruf besar/kecil dan jenis tanda hubung
              tidak masalah.
            </p>
          )}
        </div>

        <label className="mt-4 flex min-h-[44px] cursor-pointer items-start gap-2.5 text-sm">
          <input
            type="checkbox"
            checked={agreed}
            onChange={(e) => setAgreed(e.target.checked)}
            className="mt-0.5 h-5 w-5 shrink-0 accent-[#141414]"
          />
          <span>
            Saya menyetujui desain <strong className="font-mono-data">{versionLabel}</strong>{" "}
            sebagai versi final.
          </span>
        </label>

        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="min-h-[44px] rounded border border-[#C9C9C0] bg-white px-4 text-sm font-semibold text-[#141414] sm:min-h-[40px]"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={!canSubmit}
            onClick={() => onConfirm(confirmName.trim())}
            className="min-h-[44px] rounded bg-[#141414] px-4 text-sm font-semibold text-[#F3F3EF] disabled:opacity-40 sm:min-h-[40px]"
          >
            {busy ? "Menyimpan..." : `Approve ${versionLabel}`}
          </button>
        </div>
      </div>
    </div>
  );
}
