import type { ContractConfig, DesignVersionRecord } from "@/lib/domain/types";
import { PolicyError } from "@/lib/future/policy-error";

export const MAX_CONTRACT_AMOUNT_IDR = 100_000_000_000;
export const MAX_INCLUDED_REVISION_ROUNDS = 100;

export interface RevisionQuotaSummary {
  configured: boolean;
  contractAmountIdr: number | null;
  includedRounds: number | null;
  usedRounds: number;
  remainingRounds: number | null;
  extraRoundPriceIdr: number | null;
  isExhausted: boolean;
  latestRoundNumber: number;
}

/** Formats a non-negative Rupiah integer cleanly using Indonesian dot thousands separators. */
export function formatIdr(amount: number): string {
  const safe = Math.max(0, Math.round(amount));
  const formatted = String(safe).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `Rp ${formatted}`;
}

function parseOptionalIntField(
  raw: unknown,
  opts: { label: string; max: number }
): number | undefined {
  if (raw === undefined || raw === null || raw === "") {
    return undefined;
  }

  let parsed: number;
  if (typeof raw === "number") {
    parsed = raw;
  } else if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return undefined;
    if (!/^\d+$/.test(trimmed)) {
      throw new PolicyError(
        "INVALID_CONTRACT_CONFIG",
        `${opts.label} harus berupa bilangan bulat non-negatif.`,
        400
      );
    }
    parsed = Number(trimmed);
  } else {
    throw new PolicyError(
      "INVALID_CONTRACT_CONFIG",
      `${opts.label} harus berupa bilangan bulat non-negatif.`,
      400
    );
  }

  if (!Number.isSafeInteger(parsed) || parsed < 0) {
    throw new PolicyError(
      "INVALID_CONTRACT_CONFIG",
      `${opts.label} harus berupa bilangan bulat non-negatif.`,
      400
    );
  }

  if (parsed > opts.max) {
    throw new PolicyError(
      "INVALID_CONTRACT_CONFIG",
      `${opts.label} melebihi batas maksimal (${opts.max.toLocaleString("id-ID")}).`,
      400
    );
  }

  return parsed;
}

/**
 * Validates and cleans user-supplied `contract_config` payload for API create/update.
 * Returns `null` when all contract/quota fields are empty/omitted so the project runs without quota lock.
 */
export function sanitizeContractConfig(raw: unknown): ContractConfig | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== "object" || Array.isArray(raw)) {
    throw new PolicyError("INVALID_CONTRACT_CONFIG", "Format pengaturan kontrak tidak valid.", 400);
  }

  const record = raw as Record<string, unknown>;
  const contractAmountIdr = parseOptionalIntField(record.contractAmountIdr, {
    label: "Nilai kontrak (Rp)",
    max: MAX_CONTRACT_AMOUNT_IDR,
  });
  const includedRevisionRounds = parseOptionalIntField(record.includedRevisionRounds, {
    label: "Kuota putaran revisi",
    max: MAX_INCLUDED_REVISION_ROUNDS,
  });
  const extraRoundPriceIdr = parseOptionalIntField(record.extraRoundPriceIdr, {
    label: "Biaya revisi tambahan (Rp)",
    max: MAX_CONTRACT_AMOUNT_IDR,
  });

  const cleaned: ContractConfig = {};
  if (contractAmountIdr !== undefined) cleaned.contractAmountIdr = contractAmountIdr;
  if (includedRevisionRounds !== undefined) cleaned.includedRevisionRounds = includedRevisionRounds;
  if (extraRoundPriceIdr !== undefined) cleaned.extraRoundPriceIdr = extraRoundPriceIdr;

  return Object.keys(cleaned).length > 0 ? cleaned : null;
}

/**
 * Non-throwing normalizer for persisted JSONB rows or client state.
 */
export function normalizeContractConfig(raw: unknown): ContractConfig | null {
  try {
    return sanitizeContractConfig(raw);
  } catch {
    return null;
  }
}

/**
 * Computes contract & revision round quota status across uploaded project versions.
 * `v1` starts at `round_number = 0` (initial delivery); `v2..vN` consume `1..N-1` rounds.
 */
export function computeRevisionQuota(
  contractConfig: ContractConfig | null | undefined,
  versions: Pick<DesignVersionRecord, "version_number" | "round_number">[]
): RevisionQuotaSummary {
  const normalized = normalizeContractConfig(contractConfig);
  const latestVersion =
    versions.length > 0
      ? [...versions].sort((a, b) => a.version_number - b.version_number)[versions.length - 1]
      : null;
  const latestRoundNumber = Math.max(0, latestVersion?.round_number ?? 0);

  const contractAmountIdr = normalized?.contractAmountIdr ?? null;
  const includedRounds = normalized?.includedRevisionRounds ?? null;
  const extraRoundPriceIdr = normalized?.extraRoundPriceIdr ?? null;
  const remainingRounds =
    includedRounds !== null ? Math.max(0, includedRounds - latestRoundNumber) : null;
  const isExhausted = includedRounds !== null && latestRoundNumber >= includedRounds;

  return {
    configured:
      contractAmountIdr !== null || includedRounds !== null || extraRoundPriceIdr !== null,
    contractAmountIdr,
    includedRounds,
    usedRounds: latestRoundNumber,
    remainingRounds,
    extraRoundPriceIdr,
    isExhausted,
    latestRoundNumber,
  };
}

/** Formats the header strip summary text when contract or revision quota is configured. */
export function formatContractQuotaBadge(summary: RevisionQuotaSummary): string | null {
  if (!summary.configured) return null;

  const parts: string[] = [];
  if (summary.contractAmountIdr !== null) {
    parts.push(`Kontrak: ${formatIdr(summary.contractAmountIdr)}`);
  }
  if (summary.includedRounds !== null && summary.remainingRounds !== null) {
    parts.push(`Sisa Kuota Revisi: ${summary.remainingRounds} / ${summary.includedRounds}`);
  }
  if (parts.length === 0 && summary.extraRoundPriceIdr !== null) {
    parts.push(`Revisi Tambahan: ${formatIdr(summary.extraRoundPriceIdr)}/ronde`);
  }

  return parts.length > 0 ? parts.join(" • ") : null;
}
