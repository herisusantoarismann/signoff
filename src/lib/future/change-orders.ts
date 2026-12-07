import type { ChangeOrderKind, ChangeOrderRecord, ContractConfig } from "@/lib/domain/types";
import { MAX_CONTRACT_AMOUNT_IDR, normalizeContractConfig } from "@/lib/future/contract-quota";
import { PolicyError } from "@/lib/future/policy-error";

export const MAX_CHANGE_ORDER_TITLE_LENGTH = 160;
export const MAX_CHANGE_ORDER_EXTRA_ROUNDS = 20;

export interface SanitizedChangeOrderInput {
  kind: ChangeOrderKind;
  title: string;
  amountIdr: number;
  extraRounds: number;
  pinId: string | null;
}

function parseNonNegativeInt(
  raw: unknown,
  opts: { label: string; min?: number; max: number }
): number {
  const min = opts.min ?? 0;
  let parsed: number;
  if (typeof raw === "number") {
    parsed = raw;
  } else if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed || !/^\d+$/.test(trimmed)) {
      throw new PolicyError(
        "INVALID_CHANGE_ORDER",
        `${opts.label} harus berupa bilangan bulat valid.`,
        400
      );
    }
    parsed = Number(trimmed);
  } else {
    throw new PolicyError(
      "INVALID_CHANGE_ORDER",
      `${opts.label} harus berupa bilangan bulat valid.`,
      400
    );
  }

  if (!Number.isSafeInteger(parsed) || parsed < min || parsed > opts.max) {
    throw new PolicyError(
      "INVALID_CHANGE_ORDER",
      `${opts.label} harus di antara ${min.toLocaleString("id-ID")} hingga ${opts.max.toLocaleString("id-ID")}.`,
      400
    );
  }

  return parsed;
}

/**
 * Validates and normalizes payload when proposing a Change Order (extra revision round or Out of Scope pin).
 */
export function sanitizeChangeOrderInput(raw: unknown): SanitizedChangeOrderInput {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new PolicyError("INVALID_CHANGE_ORDER", "Payload change order tidak valid.", 400);
  }

  const record = raw as Record<string, unknown>;
  const kind = record.kind;
  if (kind !== "extra_round" && kind !== "out_of_scope_pin") {
    throw new PolicyError(
      "INVALID_CHANGE_ORDER",
      "Jenis change order harus 'extra_round' atau 'out_of_scope_pin'.",
      400
    );
  }

  const title = typeof record.title === "string" ? record.title.trim() : "";
  if (title.length < 1 || title.length > MAX_CHANGE_ORDER_TITLE_LENGTH) {
    throw new PolicyError(
      "INVALID_CHANGE_ORDER",
      `Judul change order wajib diisi (1–${MAX_CHANGE_ORDER_TITLE_LENGTH} karakter).`,
      400
    );
  }

  const amountIdr = parseNonNegativeInt(record.amountIdr, {
    label: "Biaya tambahan (Rp)",
    min: 0,
    max: MAX_CONTRACT_AMOUNT_IDR,
  });

  if (kind === "extra_round") {
    const extraRoundsRaw =
      record.extraRounds === undefined || record.extraRounds === null || record.extraRounds === ""
        ? 1
        : record.extraRounds;
    const extraRounds = parseNonNegativeInt(extraRoundsRaw, {
      label: "Jumlah putaran tambahan",
      min: 1,
      max: MAX_CHANGE_ORDER_EXTRA_ROUNDS,
    });
    return {
      kind,
      title,
      amountIdr,
      extraRounds,
      pinId: null,
    };
  }

  const pinId = typeof record.pinId === "string" ? record.pinId.trim() : "";
  if (!pinId) {
    throw new PolicyError(
      "INVALID_CHANGE_ORDER",
      "Pin target wajib dipilih untuk change order Out of Scope.",
      400
    );
  }

  return {
    kind,
    title,
    amountIdr,
    extraRounds: 0,
    pinId,
  };
}

/**
 * Applies an accepted Change Order as a digital addendum onto `projects.contract_config`.
 * Increments `contractAmountIdr` and (when `kind === "extra_round"`) `includedRevisionRounds`.
 */
export function applyAcceptedChangeOrderToContract(
  existingConfig: ContractConfig | null | undefined,
  order: Pick<ChangeOrderRecord, "kind" | "amount_idr" | "extra_rounds">,
  currentUsedRounds = 0
): ContractConfig {
  const base = normalizeContractConfig(existingConfig) ?? {};
  const amountToAdd = Math.max(0, Math.round(Number(order.amount_idr) || 0));
  const next: ContractConfig = {
    ...base,
    contractAmountIdr: (base.contractAmountIdr ?? 0) + amountToAdd,
  };

  if (order.kind === "extra_round") {
    const roundsToAdd = Math.max(1, Math.round(Number(order.extra_rounds) || 1));
    const currentIncluded = base.includedRevisionRounds ?? Math.max(0, currentUsedRounds);
    next.includedRevisionRounds = currentIncluded + roundsToAdd;
  }

  return next;
}
