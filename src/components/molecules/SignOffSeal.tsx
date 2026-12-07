"use client";

import React from "react";
import { Copy, ExternalLink, FileCheck2 } from "lucide-react";
import { formatIndonesianDateTime } from "@/lib/utils/dates";
import { buildWhatsAppTextUrl } from "@/lib/utils/wa-summary";
import { approvalSourceLabel, type DesignVersionRecord } from "@/lib/domain/types";

interface SignOffSealProps {
  version: DesignVersionRecord;
  projectTitle: string;
  reviewUrl: string;
  /** Hint for what happens next, e.g. "Upload versi baru." */
  nextStepHint: string;
  onCopied: () => void;
  onCopyFailed: () => void;
  onOpenCertificate?: () => void;
}

/** Plain-text proof of approval, ready to paste into WhatsApp. */
export function buildSignOffProofText(params: {
  projectTitle: string;
  version: DesignVersionRecord;
  reviewUrl: string;
}): string {
  const { projectTitle, version, reviewUrl } = params;
  const when = version.approved_at ? formatIndonesianDateTime(version.approved_at) : "";
  const recorded = version.approval_method === "owner_recorded";
  const lines = [
    `*Bukti ACC: ${projectTitle}*`,
    `Versi: ${version.label}`,
    recorded
      ? `ACC dari: ${version.approved_by_name ?? "-"} (dicatat oleh desainer via ${approvalSourceLabel(
          version.approval_source
        )})`
      : `Disetujui oleh: ${version.approved_by_name ?? "-"}`,
    `Waktu: ${when}`,
  ];
  if (version.approval_statement) lines.push(`"${version.approval_statement}"`);
  if (version.approval_note) lines.push(`Catatan: ${version.approval_note}`);
  lines.push(`Lihat di SignOff: ${reviewUrl}`);
  return lines.join("\n");
}

/**
 * The sign-off moment as a seal: a solid ink block (the square from the logo) carrying who
 * approved what and when. Emerald appears only as the small "approved" status dot.
 */
export function SignOffSeal({
  version,
  projectTitle,
  reviewUrl,
  nextStepHint,
  onCopied,
  onCopyFailed,
  onOpenCertificate,
}: SignOffSealProps) {
  const recorded = version.approval_method === "owner_recorded";
  const when = version.approved_at ? formatIndonesianDateTime(version.approved_at) : "";
  const proofText = buildSignOffProofText({ projectTitle, version, reviewUrl });
  const waProofUrl = buildWhatsAppTextUrl(proofText);

  async function copyProof() {
    try {
      await navigator.clipboard.writeText(proofText);
      onCopied();
    } catch {
      onCopyFailed();
    }
  }

  return (
    <section
      aria-label={`Bukti ACC ${version.label}`}
      className="border-b border-black bg-[#141414] px-4 py-4 text-[#F3F3EF] sm:px-6"
    >
      <div className="flex flex-wrap items-start gap-x-5 gap-y-3">
        {/* The logo's sign-off block, as the seal itself */}
        <div aria-hidden="true" className="relative mt-0.5 h-11 w-11 shrink-0 bg-[#F3F3EF]">
          <span className="absolute right-1.5 bottom-1.5 h-2 w-2 rounded-full bg-[#10B981]" />
        </div>

        <div className="min-w-0 flex-1">
          <p className="text-xs text-[#F3F3EF]/70">
            <span className="font-mono-data font-semibold text-[#F3F3EF]">
              ACC · {version.label}
            </span>
            {" · "}
            {recorded ? "Dicatat oleh desainer" : "Disetujui lewat link review"}
          </p>
          <p className="mt-0.5 truncate text-lg leading-tight font-bold sm:text-xl">
            {version.approved_by_name}
          </p>
          <p className="mt-1 text-sm text-[#F3F3EF]/85">
            <span className="font-mono-data">{when}</span>
            {recorded && version.approval_source && (
              <> · via {approvalSourceLabel(version.approval_source)}</>
            )}
          </p>
          {(version.approval_statement || version.approval_note) && (
            <p className="mt-2 max-w-[65ch] text-sm text-[#F3F3EF]/85">
              {version.approval_statement && <>&ldquo;{version.approval_statement}&rdquo;</>}
              {version.approval_statement && version.approval_note && " "}
              {version.approval_note && <>Catatan: {version.approval_note}</>}
            </p>
          )}
          <p className="mt-2 text-xs text-[#F3F3EF]/70">{nextStepHint}</p>
        </div>

        <div className="flex w-full flex-wrap gap-2 sm:w-auto">
          <a
            href={waProofUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded bg-[#F3F3EF] px-4 text-sm font-semibold text-[#141414] transition hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F3F3EF] sm:flex-initial"
          >
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
            Kirim ke WA
          </a>
          <button
            type="button"
            onClick={copyProof}
            className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded border border-[#F3F3EF] px-4 text-sm font-semibold text-[#F3F3EF] transition hover:bg-[#F3F3EF] hover:text-[#141414] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F3F3EF] sm:flex-initial"
          >
            <Copy className="h-4 w-4" aria-hidden="true" />
            Salin bukti ACC ke WA
          </button>
          {onOpenCertificate && (
            <button
              type="button"
              onClick={onOpenCertificate}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded border border-[#F3F3EF]/60 px-4 text-sm font-semibold text-[#F3F3EF] transition hover:bg-[#F3F3EF] hover:text-[#141414] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F3F3EF] sm:flex-initial"
            >
              <FileCheck2 className="h-4 w-4" aria-hidden="true" />
              Export PDF
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
