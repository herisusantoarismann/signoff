"use client";

import React from "react";
import { Printer, X } from "lucide-react";
import { useFocusTrap } from "@/lib/a11y/use-focus-trap";
import { computeRevisionQuota, formatIdr } from "@/lib/future/contract-quota";
import { getDictionary, type AppLocale } from "@/lib/i18n";
import { formatIndonesianDateTime } from "@/lib/utils/dates";
import type {
  ChangeOrderRecord,
  ContractConfig,
  DesignFrameRecord,
  DesignVersionRecord,
  PinRecord,
} from "@/lib/domain/types";

interface SignOffCertificateModalProps {
  open: boolean;
  projectTitle: string;
  studioName: string | null;
  clientName: string | null;
  locale: AppLocale;
  contractConfig?: ContractConfig | null;
  versions: DesignVersionRecord[];
  activeVersion: DesignVersionRecord | null;
  frames: DesignFrameRecord[];
  pins: PinRecord[];
  changeOrders: ChangeOrderRecord[];
  onClose: () => void;
}

/**
 * Print-ready Sign-Off Certificate & Revision Report (exportable to PDF via browser print dialog).
 */
export function SignOffCertificateModal({
  open,
  projectTitle,
  studioName,
  clientName,
  locale,
  contractConfig,
  versions,
  activeVersion,
  frames,
  pins,
  changeOrders,
  onClose,
}: SignOffCertificateModalProps) {
  const trapRef = useFocusTrap<HTMLDivElement>(open, onClose);
  if (!open || !activeVersion) return null;

  const dict = getDictionary(locale);
  const t = dict.certificate;
  const quota = computeRevisionQuota(contractConfig, versions);
  const frameTitleMap = new Map(frames.map((f) => [f.id, f.title]));
  const versionFrameIds = new Set(
    frames.filter((f) => f.version_id === activeVersion.id).map((f) => f.id)
  );
  const submittedPins = pins.filter((p) => p.submitted_at !== null);
  const resolvedPins = submittedPins.filter(
    (p) => versionFrameIds.has(p.frame_id) && p.status === "resolved"
  );
  const verifiedFixes = submittedPins.filter((p) => Boolean(p.client_verified_at));
  const acceptedOrders = changeOrders.filter((c) => c.status === "accepted");

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 print:static print:bg-white print:p-0"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t.title}
        ref={trapRef}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        id="signoff-print-certificate"
        className="max-h-[90dvh] w-full max-w-2xl overflow-y-auto rounded-lg border border-[#C9C9C0] bg-white p-6 text-[#141414] shadow-2xl print:max-h-none print:overflow-visible print:rounded-none print:border-0 print:shadow-none"
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#DFDFD8] pb-4">
          <div>
            <p className="font-mono-data text-xs font-bold tracking-wider text-[#52524E] uppercase">
              signoff
            </p>
            <h2 className="mt-1 text-lg font-bold tracking-tight">{t.title}</h2>
            <p className="mt-0.5 text-xs text-[#52524E]">{t.subtitle}</p>
          </div>
          <div className="flex items-center gap-2 print:hidden">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded bg-[#141414] px-3.5 text-xs font-bold text-[#F3F3EF] hover:bg-neutral-800"
            >
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.printCta}</span>
            </button>
            <button
              type="button"
              aria-label={dict.common.close}
              onClick={onClose}
              className="rounded p-1.5 text-[#52524E] hover:bg-[#F3F3EF]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <dl className="mt-4 grid grid-cols-1 gap-3 rounded border border-[#DFDFD8] bg-[#FAFAF8] p-4 text-xs sm:grid-cols-2">
          <div>
            <dt className="text-[#52524E]">{t.projectLabel}</dt>
            <dd className="mt-0.5 font-bold text-[#141414]">{projectTitle}</dd>
          </div>
          <div>
            <dt className="text-[#52524E]">{t.versionLabel}</dt>
            <dd className="font-mono-data mt-0.5 font-bold text-[#141414]">
              {activeVersion.label} ({activeVersion.status})
            </dd>
          </div>
          <div>
            <dt className="text-[#52524E]">{t.studioLabel}</dt>
            <dd className="mt-0.5 font-semibold text-[#141414]">{studioName || "—"}</dd>
          </div>
          <div>
            <dt className="text-[#52524E]">{t.clientLabel}</dt>
            <dd className="mt-0.5 font-semibold text-[#141414]">{clientName || "—"}</dd>
          </div>
          {activeVersion.status === "approved" && (
            <>
              <div>
                <dt className="text-[#52524E]">{t.approvedByLabel}</dt>
                <dd className="mt-0.5 font-bold text-[#141414]">
                  {activeVersion.approved_by_name ?? "—"}
                </dd>
              </div>
              <div>
                <dt className="text-[#52524E]">{t.approvedAtLabel}</dt>
                <dd className="font-mono-data mt-0.5 text-[#141414]">
                  {activeVersion.approved_at
                    ? formatIndonesianDateTime(activeVersion.approved_at)
                    : "—"}
                </dd>
              </div>
            </>
          )}
        </dl>

        {activeVersion.approval_statement && (
          <div className="mt-4 rounded border-l-4 border-[#141414] bg-[#F3F3EF] px-4 py-3 text-xs">
            <p className="font-semibold text-[#52524E]">{t.statementLabel}</p>
            <p className="mt-1 font-bold text-[#141414]">
              &ldquo;{activeVersion.approval_statement}&rdquo;
            </p>
          </div>
        )}

        {quota.configured && (
          <div className="mt-4 rounded border border-[#DFDFD8] p-4 text-xs">
            <h3 className="font-bold text-[#141414]">{t.contractSummaryLabel}</h3>
            <p className="font-mono-data mt-1 text-[#52524E]">
              {quota.contractAmountIdr !== null ? formatIdr(quota.contractAmountIdr) : "—"}
              {quota.includedRounds !== null
                ? ` · Kuota Revisi: ${quota.usedRounds} / ${quota.includedRounds}`
                : ""}
            </p>
          </div>
        )}

        {acceptedOrders.length > 0 && (
          <div className="mt-4">
            <h3 className="text-xs font-bold text-[#141414]">{t.addendumsLabel}</h3>
            <ul className="mt-2 divide-y divide-[#DFDFD8] rounded border border-[#DFDFD8] text-xs">
              {acceptedOrders.map((co) => (
                <li key={co.id} className="flex items-center justify-between gap-2 px-3 py-2">
                  <span>
                    <strong className="font-semibold">{co.title}</strong>
                    {co.accepted_by_name ? ` · ${co.accepted_by_name}` : ""}
                  </span>
                  <span className="font-mono-data font-bold">+{formatIdr(co.amount_idr)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="mt-4">
          <h3 className="text-xs font-bold text-[#141414]">
            {t.resolvedPinsLabel} ({resolvedPins.length}) · {t.verifiedFixesLabel} (
            {verifiedFixes.length})
          </h3>
          {resolvedPins.length === 0 ? (
            <p className="mt-1.5 text-xs text-[#52524E]">{t.noResolvedPins}</p>
          ) : (
            <ul className="mt-2 divide-y divide-[#DFDFD8] rounded border border-[#DFDFD8] text-xs">
              {resolvedPins.map((p) => (
                <li key={p.id} className="flex items-start justify-between gap-2 px-3 py-2">
                  <div className="min-w-0">
                    <span className="font-mono-data font-bold">#{p.pin_number}</span>{" "}
                    <span className="text-[#52524E]">
                      ({frameTitleMap.get(p.frame_id) ?? "Frame"})
                    </span>
                    <p className="mt-0.5 text-[#141414]">
                      {p.comments.find((c) => !c.deleted_at)?.body || "—"}
                    </p>
                  </div>
                  {p.client_verified_at && (
                    <span className="shrink-0 rounded bg-[#10B981]/15 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                      {t.verifiedBadge}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
