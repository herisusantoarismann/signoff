"use client";

import React, { useState } from "react";
import { Check, Copy, ExternalLink } from "lucide-react";
import {
  buildWhatsAppTextUrl,
  formatWhatsAppSummary,
  type WaSummaryFilter,
} from "@/lib/utils/wa-summary";

const FILTER_OPTIONS: { value: WaSummaryFilter; label: string }[] = [
  { value: "unfinished", label: "Belum selesai" },
  { value: "open", label: "Open" },
  { value: "in_progress", label: "Dikerjakan" },
  { value: "resolved", label: "Selesai" },
];
import type { DesignFrameRecord, PinRecord } from "@/lib/domain/types";
import { useFocusTrap } from "@/lib/a11y/use-focus-trap";

interface CopyWaSummaryModalProps {
  open: boolean;
  projectTitle: string;
  versionLabel: string;
  reviewUrl?: string;
  pins: PinRecord[];
  frames: DesignFrameRecord[];
  onClose: () => void;
  onCopied?: () => void;
}

export function CopyWaSummaryModal({
  open,
  projectTitle,
  versionLabel,
  reviewUrl,
  pins,
  frames,
  onClose,
  onCopied,
}: CopyWaSummaryModalProps) {
  const [statusFilter, setStatusFilter] = useState<WaSummaryFilter>("unfinished");
  const [copied, setCopied] = useState(false);

  const trapRef = useFocusTrap<HTMLDivElement>(open, onClose);
  if (!open) return null;

  const summaryText = formatWhatsAppSummary({
    projectTitle,
    versionLabel,
    pins,
    frames,
    statusFilter,
  });
  const waShareHref = summaryText
    ? buildWhatsAppTextUrl(
        reviewUrl ? `${summaryText}\n\nLihat di SignOff: ${reviewUrl}` : summaryText
      )
    : "";

  async function handleCopy() {
    if (!summaryText) return;
    try {
      await navigator.clipboard.writeText(summaryText);
      setCopied(true);
      onCopied?.();
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback: user copies manually from selectable textarea
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        ref={trapRef}
        tabIndex={-1}
        aria-modal="true"
        className="w-full max-w-md rounded-lg border border-[#C9C9C0] bg-white p-5 text-[#141414] shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-base font-bold">Copy Ringkasan ke WhatsApp</h2>

        <div
          role="radiogroup"
          aria-label="Pin yang diringkas"
          className="mt-3 grid grid-cols-2 gap-2"
        >
          {FILTER_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={statusFilter === opt.value}
              onClick={() => setStatusFilter(opt.value)}
              className={`min-h-[44px] rounded border text-xs font-semibold sm:min-h-[36px] ${
                statusFilter === opt.value
                  ? "border-[#141414] bg-[#141414] text-[#F3F3EF]"
                  : "border-[#C9C9C0] bg-white text-[#141414]"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {!summaryText ? (
          <div className="mt-3 rounded border border-[#DFDFD8] bg-[#F3F3EF] p-4 text-center text-xs text-[#52524E]">
            Tidak ada pin{" "}
            <strong>
              {FILTER_OPTIONS.find((o) => o.value === statusFilter)?.label.toLowerCase()}
            </strong>{" "}
            pada <span className="font-mono-data">{versionLabel}</span>.
          </div>
        ) : (
          <textarea
            readOnly
            rows={7}
            value={summaryText}
            onFocus={(e) => e.currentTarget.select()}
            className="font-mono-data mt-3 w-full rounded border border-[#C9C9C0] bg-[#FAFAF8] p-2.5 text-xs"
          />
        )}

        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] rounded border border-[#C9C9C0] px-4 text-sm font-semibold"
          >
            Tutup
          </button>
          {waShareHref && (
            <a
              href={waShareHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded border border-[#141414] bg-white px-4 text-sm font-semibold text-[#141414] hover:bg-[#F3F3EF]"
            >
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
              Kirim ke WA
            </a>
          )}
          <button
            type="button"
            disabled={!summaryText}
            onClick={handleCopy}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded bg-[#141414] px-4 text-sm font-semibold text-[#F3F3EF] disabled:opacity-40"
          >
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            {copied ? "Tersalin" : "Copy Ringkasan"}
          </button>
        </div>
      </div>
    </div>
  );
}
