"use client";

import React, { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import type { ContractConfig } from "@/lib/domain/types";
import {
  MAX_CONTRACT_AMOUNT_IDR,
  MAX_INCLUDED_REVISION_ROUNDS,
  sanitizeContractConfig,
} from "@/lib/future/contract-quota";

export interface ContractConfigDraft {
  contractAmountIdr: string;
  includedRevisionRounds: string;
  extraRoundPriceIdr: string;
}

export const EMPTY_CONTRACT_DRAFT: ContractConfigDraft = {
  contractAmountIdr: "",
  includedRevisionRounds: "",
  extraRoundPriceIdr: "",
};

export function toContractConfigDraft(cfg?: ContractConfig | null): ContractConfigDraft {
  if (!cfg) return { ...EMPTY_CONTRACT_DRAFT };
  return {
    contractAmountIdr: cfg.contractAmountIdr !== undefined ? String(cfg.contractAmountIdr) : "",
    includedRevisionRounds:
      cfg.includedRevisionRounds !== undefined ? String(cfg.includedRevisionRounds) : "",
    extraRoundPriceIdr: cfg.extraRoundPriceIdr !== undefined ? String(cfg.extraRoundPriceIdr) : "",
  };
}

export function parseContractConfigDraft(draft: ContractConfigDraft): {
  value: ContractConfig | null;
  error: string | null;
} {
  try {
    const value = sanitizeContractConfig({
      contractAmountIdr: draft.contractAmountIdr,
      includedRevisionRounds: draft.includedRevisionRounds,
      extraRoundPriceIdr: draft.extraRoundPriceIdr,
    });
    return { value, error: null };
  } catch (err) {
    return {
      value: null,
      error: err instanceof Error ? err.message : "Pengaturan kontrak tidak valid.",
    };
  }
}

interface ContractConfigFieldsProps {
  value: ContractConfigDraft;
  onChange: (next: ContractConfigDraft) => void;
  defaultExpanded?: boolean;
}

/**
 * Optional contract amount & revision round quota inputs shared by create & settings modals.
 */
export function ContractConfigFields({
  value,
  onChange,
  defaultExpanded = false,
}: ContractConfigFieldsProps) {
  const hasAnyValue = Boolean(
    value.contractAmountIdr || value.includedRevisionRounds || value.extraRoundPriceIdr
  );
  const [expanded, setExpanded] = useState(defaultExpanded || hasAnyValue);

  const digitsOnly = (raw: string, maxLen: number) => raw.replace(/\D/g, "").slice(0, maxLen);

  return (
    <div className="rounded border border-[#DFDFD8] bg-[#FAFAF8] p-3">
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-center justify-between text-left text-xs font-semibold text-[#141414]"
      >
        <span className="inline-flex items-center gap-1.5">
          {expanded ? (
            <ChevronDown className="h-3.5 w-3.5 text-[#52524E]" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 text-[#52524E]" />
          )}
          Kontrak &amp; kuota revisi (opsional)
        </span>
        {hasAnyValue && !expanded && (
          <span className="font-mono-data text-[11px] font-medium text-[#52524E]">Terisi</span>
        )}
      </button>

      {expanded && (
        <div className="mt-3 space-y-2.5 border-t border-[#DFDFD8] pt-3">
          <div>
            <label htmlFor="contract-amount-idr" className="block text-xs font-semibold">
              Nilai kontrak (Rp)
            </label>
            <input
              id="contract-amount-idr"
              inputMode="numeric"
              value={value.contractAmountIdr}
              onChange={(e) =>
                onChange({
                  ...value,
                  contractAmountIdr: digitsOnly(
                    e.target.value,
                    String(MAX_CONTRACT_AMOUNT_IDR).length
                  ),
                })
              }
              placeholder="Misal: 15000000"
              className="font-mono-data mt-1 min-h-[38px] w-full rounded border border-[#C9C9C0] bg-white px-3 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div>
              <label htmlFor="contract-included-rounds" className="block text-xs font-semibold">
                Kuota putaran revisi
              </label>
              <input
                id="contract-included-rounds"
                inputMode="numeric"
                value={value.includedRevisionRounds}
                onChange={(e) =>
                  onChange({
                    ...value,
                    includedRevisionRounds: digitsOnly(
                      e.target.value,
                      String(MAX_INCLUDED_REVISION_ROUNDS).length
                    ),
                  })
                }
                placeholder="Misal: 3"
                className="font-mono-data mt-1 min-h-[38px] w-full rounded border border-[#C9C9C0] bg-white px-3 text-sm"
              />
            </div>
            <div>
              <label htmlFor="contract-extra-round-price" className="block text-xs font-semibold">
                Biaya tambahan / ronde (Rp)
              </label>
              <input
                id="contract-extra-round-price"
                inputMode="numeric"
                value={value.extraRoundPriceIdr}
                onChange={(e) =>
                  onChange({
                    ...value,
                    extraRoundPriceIdr: digitsOnly(
                      e.target.value,
                      String(MAX_CONTRACT_AMOUNT_IDR).length
                    ),
                  })
                }
                placeholder="Misal: 1500000"
                className="font-mono-data mt-1 min-h-[38px] w-full rounded border border-[#C9C9C0] bg-white px-3 text-sm"
              />
            </div>
          </div>

          <p className="text-[11px] leading-relaxed text-[#52524E]">
            v1 adalah pengiriman awal (putaran 0); v2 dan seterusnya mengurangi kuota revisi secara
            otomatis. Kosongkan semua jika tanpa batas putaran.
          </p>
        </div>
      )}
    </div>
  );
}
