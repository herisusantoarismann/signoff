import { describe, expect, it } from "vitest";
import {
  MAX_CONTRACT_AMOUNT_IDR,
  MAX_INCLUDED_REVISION_ROUNDS,
  computeRevisionQuota,
  formatContractQuotaBadge,
  formatIdr,
  normalizeContractConfig,
  sanitizeContractConfig,
} from "@/lib/future/contract-quota";
import { PolicyError } from "@/lib/future/revision-policy";

describe("contract & revision quota engine", () => {
  it("formats IDR amounts cleanly with dot thousands separators", () => {
    expect(formatIdr(0)).toBe("Rp 0");
    expect(formatIdr(15000000)).toBe("Rp 15.000.000");
    expect(formatIdr(1500000.4)).toBe("Rp 1.500.000");
    expect(formatIdr(-500)).toBe("Rp 0");
  });

  it("sanitizes valid contract configs and drops empty objects to null", () => {
    expect(sanitizeContractConfig(undefined)).toBeNull();
    expect(sanitizeContractConfig(null)).toBeNull();
    expect(sanitizeContractConfig({})).toBeNull();
    expect(
      sanitizeContractConfig({
        contractAmountIdr: "",
        includedRevisionRounds: null,
        extraRoundPriceIdr: undefined,
      })
    ).toBeNull();

    expect(
      sanitizeContractConfig({
        contractAmountIdr: "15000000",
        includedRevisionRounds: "3",
        extraRoundPriceIdr: 1500000,
      })
    ).toEqual({
      contractAmountIdr: 15_000_000,
      includedRevisionRounds: 3,
      extraRoundPriceIdr: 1_500_000,
    });

    // 0 free revision rounds is a valid contract boundary (no free revisions after v1)
    expect(sanitizeContractConfig({ includedRevisionRounds: 0 })).toEqual({
      includedRevisionRounds: 0,
    });
  });

  it.each([
    ["array payload", [15000000]],
    ["primitive payload", "15000000"],
    ["negative contract amount", { contractAmountIdr: -1 }],
    ["decimal rounds", { includedRevisionRounds: 1.5 }],
    ["non-numeric string", { includedRevisionRounds: "tiga" }],
    ["rounds over limit", { includedRevisionRounds: MAX_INCLUDED_REVISION_ROUNDS + 1 }],
    ["amount over limit", { contractAmountIdr: MAX_CONTRACT_AMOUNT_IDR + 1 }],
  ])("rejects invalid config (%s) with 400 PolicyError", (_label, payload) => {
    expect(() => sanitizeContractConfig(payload)).toThrow(PolicyError);
    try {
      sanitizeContractConfig(payload);
    } catch (err) {
      expect((err as PolicyError).status).toBe(400);
      expect((err as PolicyError).code).toBe("INVALID_CONTRACT_CONFIG");
    }
  });

  it("normalizes corrupted DB JSONB without throwing", () => {
    expect(normalizeContractConfig({ includedRevisionRounds: -5 })).toBeNull();
    expect(normalizeContractConfig({ contractAmountIdr: 5000000 })).toEqual({
      contractAmountIdr: 5_000_000,
    });
  });

  it("computes remaining quota across v1..v5 and formats header badge text", () => {
    const config = {
      contractAmountIdr: 15_000_000,
      includedRevisionRounds: 3,
      extraRoundPriceIdr: 1_500_000,
    };

    const unconfigured = computeRevisionQuota(null, [{ version_number: 1, round_number: 0 }]);
    expect(unconfigured.configured).toBe(false);
    expect(unconfigured.isExhausted).toBe(false);
    expect(formatContractQuotaBadge(unconfigured)).toBeNull();

    const onV1 = computeRevisionQuota(config, [{ version_number: 1, round_number: 0 }]);
    expect(onV1).toMatchObject({
      configured: true,
      usedRounds: 0,
      remainingRounds: 3,
      isExhausted: false,
    });
    expect(formatContractQuotaBadge(onV1)).toBe(
      "Kontrak: Rp 15.000.000 • Sisa Kuota Revisi: 3 / 3"
    );

    const onV3 = computeRevisionQuota(config, [
      { version_number: 1, round_number: 0 },
      { version_number: 2, round_number: 1 },
      { version_number: 3, round_number: 2 },
    ]);
    expect(onV3).toMatchObject({ usedRounds: 2, remainingRounds: 1, isExhausted: false });
    expect(formatContractQuotaBadge(onV3)).toBe(
      "Kontrak: Rp 15.000.000 • Sisa Kuota Revisi: 1 / 3"
    );

    const onV4 = computeRevisionQuota(config, [
      { version_number: 1, round_number: 0 },
      { version_number: 4, round_number: 3 },
    ]);
    expect(onV4).toMatchObject({ usedRounds: 3, remainingRounds: 0, isExhausted: true });
    expect(formatContractQuotaBadge(onV4)).toBe(
      "Kontrak: Rp 15.000.000 • Sisa Kuota Revisi: 0 / 3"
    );

    // Partial configs
    expect(
      formatContractQuotaBadge(
        computeRevisionQuota({ includedRevisionRounds: 2 }, [
          { version_number: 2, round_number: 1 },
        ])
      )
    ).toBe("Sisa Kuota Revisi: 1 / 2");
    expect(
      formatContractQuotaBadge(computeRevisionQuota({ contractAmountIdr: 8_000_000 }, []))
    ).toBe("Kontrak: Rp 8.000.000");
    expect(
      formatContractQuotaBadge(computeRevisionQuota({ extraRoundPriceIdr: 500_000 }, []))
    ).toBe("Revisi Tambahan: Rp 500.000/ronde");
  });
});
