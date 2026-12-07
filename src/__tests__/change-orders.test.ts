import { describe, expect, it } from "vitest";
import {
  MAX_CHANGE_ORDER_EXTRA_ROUNDS,
  applyAcceptedChangeOrderToContract,
  sanitizeChangeOrderInput,
} from "@/lib/future/change-orders";
import { MAX_CONTRACT_AMOUNT_IDR } from "@/lib/future/contract-quota";
import {
  PolicyError,
  assertCanProposeChangeOrder,
  assertCanRespondChangeOrder,
  assertCanSetPinScope,
} from "@/lib/future/revision-policy";

describe("change orders helper & state machine guards", () => {
  it("sanitizes valid out_of_scope_pin and extra_round inputs", () => {
    expect(
      sanitizeChangeOrderInput({
        kind: "out_of_scope_pin",
        title: "  Tambah halaman checkout baru  ",
        amountIdr: "2500000",
        pinId: "pin-123",
      })
    ).toEqual({
      kind: "out_of_scope_pin",
      title: "Tambah halaman checkout baru",
      amountIdr: 2_500_000,
      extraRounds: 0,
      pinId: "pin-123",
    });

    expect(
      sanitizeChangeOrderInput({
        kind: "extra_round",
        title: "Putaran tambahan v5",
        amountIdr: 1_500_000,
      })
    ).toEqual({
      kind: "extra_round",
      title: "Putaran tambahan v5",
      amountIdr: 1_500_000,
      extraRounds: 1,
      pinId: null,
    });
  });

  it.each([
    ["array payload", []],
    ["invalid kind", { kind: "discount", title: "X", amountIdr: 100 }],
    ["empty title", { kind: "extra_round", title: "   ", amountIdr: 100 }],
    ["title too long", { kind: "extra_round", title: "a".repeat(161), amountIdr: 100 }],
    ["negative amount", { kind: "extra_round", title: "X", amountIdr: -1 }],
    [
      "amount over max",
      { kind: "extra_round", title: "X", amountIdr: MAX_CONTRACT_AMOUNT_IDR + 1 },
    ],
    ["non-numeric amount", { kind: "extra_round", title: "X", amountIdr: "gratis" }],
    ["zero extra rounds", { kind: "extra_round", title: "X", amountIdr: 100, extraRounds: 0 }],
    [
      "too many extra rounds",
      {
        kind: "extra_round",
        title: "X",
        amountIdr: 100,
        extraRounds: MAX_CHANGE_ORDER_EXTRA_ROUNDS + 1,
      },
    ],
    ["missing pinId", { kind: "out_of_scope_pin", title: "X", amountIdr: 100, pinId: " " }],
  ])("rejects invalid change order payload (%s) with 400", (_label, payload) => {
    try {
      sanitizeChangeOrderInput(payload);
      expect.fail("Should have thrown INVALID_CHANGE_ORDER");
    } catch (err) {
      expect(err).toBeInstanceOf(PolicyError);
      expect((err as PolicyError).status).toBe(400);
      expect((err as PolicyError).code).toBe("INVALID_CHANGE_ORDER");
    }
  });

  it("applies accepted Change Order addendum onto contract_config accurately", () => {
    const base = {
      contractAmountIdr: 15_000_000,
      includedRevisionRounds: 3,
      extraRoundPriceIdr: 1_500_000,
    };

    expect(
      applyAcceptedChangeOrderToContract(base, {
        kind: "out_of_scope_pin",
        amount_idr: 2_000_000,
        extra_rounds: 0,
      })
    ).toEqual({
      contractAmountIdr: 17_000_000,
      includedRevisionRounds: 3,
      extraRoundPriceIdr: 1_500_000,
    });

    expect(
      applyAcceptedChangeOrderToContract(base, {
        kind: "extra_round",
        amount_idr: 1_500_000,
        extra_rounds: 2,
      })
    ).toEqual({
      contractAmountIdr: 16_500_000,
      includedRevisionRounds: 5,
      extraRoundPriceIdr: 1_500_000,
    });

    // When contract_config was previously null, extra_round starts quota cleanly from usedRounds
    expect(
      applyAcceptedChangeOrderToContract(
        null,
        { kind: "extra_round", amount_idr: 1_000_000, extra_rounds: 1 },
        2
      )
    ).toEqual({
      contractAmountIdr: 1_000_000,
      includedRevisionRounds: 3,
    });
  });

  it("enforces actor role, status, draft, and archive guards on scope & Change Orders", () => {
    expect(() =>
      assertCanSetPinScope({
        project: { archived_at: null },
        version: { status: "in_review", label: "v2" },
        pin: { submitted_at: "2026-12-01T00:00:00Z" },
        actorRole: "owner",
      })
    ).not.toThrow();

    expect(() =>
      assertCanSetPinScope({
        project: { archived_at: null },
        version: { status: "in_review", label: "v2" },
        pin: { submitted_at: "2026-12-01T00:00:00Z" },
        actorRole: "client",
      })
    ).toThrowError(/pemilik proyek/);

    expect(() =>
      assertCanSetPinScope({
        project: { archived_at: null },
        version: { status: "in_review", label: "v2" },
        pin: { submitted_at: null },
        actorRole: "owner",
      })
    ).toThrowError(/draft/i);

    expect(() =>
      assertCanProposeChangeOrder({
        project: { archived_at: "2026-12-01T00:00:00Z" },
        actorRole: "owner",
      })
    ).toThrowError(/diarsip/);

    expect(() =>
      assertCanProposeChangeOrder({ project: { archived_at: null }, actorRole: "client" })
    ).toThrowError(/pemilik proyek/);

    expect(() =>
      assertCanRespondChangeOrder({
        project: { archived_at: null },
        order: { status: "proposed" },
        actorRole: "client",
      })
    ).not.toThrow();

    expect(() =>
      assertCanRespondChangeOrder({
        project: { archived_at: null },
        order: { status: "proposed" },
        actorRole: "owner",
      })
    ).toThrowError(/klien/);

    expect(() =>
      assertCanRespondChangeOrder({
        project: { archived_at: null },
        order: { status: "accepted" },
        actorRole: "client",
      })
    ).toThrowError(/diputuskan sebelumnya/);
  });
});
