"use client";

import React from "react";
import { ShieldCheck, AlertTriangle } from "lucide-react";
import { formatContractQuotaBadge, type RevisionQuotaSummary } from "@/lib/future/contract-quota";

interface ContractQuotaBadgeProps {
  summary: RevisionQuotaSummary;
  variant?: "dark" | "light";
  className?: string;
}

/**
 * Displays live contract amount and remaining revision quota for transparent scope tracking.
 */
export function ContractQuotaBadge({
  summary,
  variant = "dark",
  className = "",
}: ContractQuotaBadgeProps) {
  const label = formatContractQuotaBadge(summary);
  if (!label) return null;

  const isExhausted = summary.isExhausted;

  const toneClasses =
    variant === "dark"
      ? isExhausted
        ? "border-amber-500/40 bg-amber-500/15 text-amber-200"
        : "border-slate-700 bg-slate-900/90 text-slate-200"
      : isExhausted
        ? "border-amber-300 bg-amber-50 text-amber-900"
        : "border-[#C9C9C0] bg-[#FAFAF8] text-[#141414]";

  return (
    <span
      data-testid="contract-quota-badge"
      className={`font-mono-data inline-flex items-center gap-1.5 rounded border px-2.5 py-0.5 text-[11px] font-medium ${toneClasses} ${className}`}
    >
      {isExhausted ? (
        <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
      ) : (
        <ShieldCheck className="h-3 w-3 shrink-0 opacity-75" aria-hidden="true" />
      )}
      <span>{label}</span>
    </span>
  );
}
