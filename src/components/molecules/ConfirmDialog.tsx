"use client";

import React from "react";
import { Trash2 } from "lucide-react";
import { useFocusTrap } from "@/lib/a11y/use-focus-trap";

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  destructive = false,
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const trapRef = useFocusTrap<HTMLDivElement>(open, onCancel);
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4"
      onClick={onCancel}
    >
      <div
        role="alertdialog"
        ref={trapRef}
        tabIndex={-1}
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        className="w-full max-w-md rounded-lg border border-[#C9C9C0] bg-white p-5 text-[#141414] shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="confirm-dialog-title" className="text-base font-bold">
          {title}
        </h2>
        <p className="mt-2 text-sm text-[#52524E]">{description}</p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="min-h-[40px] rounded border border-[#C9C9C0] bg-white px-4 text-sm font-semibold text-[#141414] hover:bg-[#F3F3EF]"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className="inline-flex min-h-[40px] items-center gap-2 rounded bg-[#141414] px-4 text-sm font-semibold text-[#F3F3EF] hover:bg-neutral-800 disabled:opacity-50"
          >
            {destructive && !busy && <Trash2 className="h-4 w-4" aria-hidden="true" />}
            {busy ? "Memproses..." : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
