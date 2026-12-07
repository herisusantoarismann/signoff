import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { computeBusinessAnalytics } from "@/lib/future/analytics";
import { areAspectRatiosCompatible, computeDiffMask } from "@/lib/canvas/image-diff";
import { getDictionary, localizeApiError, normalizeLocale } from "@/lib/i18n";
import {
  PolicyError,
  assertCanApproveVersion,
  assertCanTogglePinVote,
  assertCanVerifyPinFix,
  buildApprovalStatement,
} from "@/lib/future/revision-policy";

describe("Phase 2.3–2.7 pure engines (analytics, visual diff, i18n, policies)", () => {
  it("computes accurate freelancer business analytics metrics and category breakdown", () => {
    const empty = computeBusinessAnalytics({
      projects: [],
      versions: [],
      pins: [],
      changeOrders: [],
    });
    expect(empty.totalProjects).toBe(0);
    expect(empty.avgDaysToApproval).toBeNull();
    expect(empty.avgRevisionRounds).toBe(0);

    const summary = computeBusinessAnalytics({
      projects: [
        {
          id: "p1",
          archived_at: null,
          contract_config: { contractAmountIdr: 15_000_000, includedRevisionRounds: 3 },
        },
        {
          id: "p2",
          archived_at: "2026-12-05T00:00:00Z",
          contract_config: { contractAmountIdr: 10_000_000 },
        },
      ],
      versions: [
        {
          project_id: "p1",
          round_number: 0,
          status: "changes_requested",
          created_at: "2026-12-01T00:00:00Z",
          approved_at: null,
        },
        {
          project_id: "p1",
          round_number: 2,
          status: "approved",
          created_at: "2026-12-03T00:00:00Z",
          approved_at: "2026-12-05T00:00:00Z",
        },
        {
          project_id: "p2",
          round_number: 1,
          status: "in_review",
          created_at: "2026-12-04T00:00:00Z",
          approved_at: null,
        },
      ],
      pins: [
        {
          project_id: "p1",
          category: "visual",
          scope_status: "out_of_scope",
          submitted_at: "2026-12-02T00:00:00Z",
        },
        {
          project_id: "p1",
          category: "visual",
          scope_status: "in_scope",
          submitted_at: "2026-12-02T00:00:00Z",
        },
        {
          project_id: "p1",
          category: "copy",
          scope_status: "in_scope",
          submitted_at: "2026-12-02T00:00:00Z",
        },
        // Draft pin should be ignored
        {
          project_id: "p2",
          category: "bug",
          scope_status: "out_of_scope",
          submitted_at: null,
        },
      ],
      changeOrders: [
        { project_id: "p1", status: "accepted", amount_idr: 2_000_000 },
        { project_id: "p1", status: "proposed", amount_idr: 5_000_000 },
      ],
    });

    expect(summary.totalProjects).toBe(2);
    expect(summary.approvedProjects).toBe(1);
    expect(summary.activeProjects).toBe(1);
    expect(summary.avgDaysToApproval).toBe(4);
    expect(summary.avgRevisionRounds).toBe(1.5);
    expect(summary.totalSubmittedPins).toBe(3);
    expect(summary.outOfScopePins).toBe(1);
    expect(summary.outOfScopeSharePct).toBe(33.3);
    expect(summary.totalContractValueIdr).toBe(25_000_000);
    expect(summary.acceptedChangeOrderTotalIdr).toBe(2_000_000);
    expect(summary.topCategories[0]).toEqual({
      category: "visual",
      count: 2,
      sharePct: 66.7,
    });
  });

  it("computes visual pixel diff masks and detects aspect ratio mismatches cleanly", () => {
    expect(areAspectRatiosCompatible(1280, 800, 640, 400)).toBe(true);
    expect(areAspectRatiosCompatible(1280, 800, 390, 844)).toBe(false);
    expect(areAspectRatiosCompatible(0, 800, 640, 400)).toBe(false);

    const a = new Uint8ClampedArray([
      10,
      10,
      10,
      255, // pixel 0
      20,
      20,
      20,
      255, // pixel 1
    ]);
    const bSame = new Uint8ClampedArray([15, 12, 10, 255, 22, 20, 20, 255]);
    const sameRes = computeDiffMask(a, bSame, 2, 1, 32);
    expect(sameRes.changedPixels).toBe(0);

    const bChanged = new Uint8ClampedArray([250, 10, 10, 255, 20, 20, 20, 255]);
    const diffRes = computeDiffMask(a, bChanged, 2, 1, 32);
    expect(diffRes.changedPixels).toBe(1);
    expect(diffRes.mask[0]).toBe(244);
    expect(diffRes.mask[3]).toBe(140);
    expect(diffRes.mask[7]).toBe(0);
  });

  it("resolves bilingual dictionaries, error codes, and approval statements", () => {
    expect(normalizeLocale("en")).toBe("en");
    expect(normalizeLocale("fr")).toBe("id");

    const idDict = getDictionary("id");
    const enDict = getDictionary("en");
    expect(idDict.workspace.changeOrderApprove).toBe("Setujui Biaya Tambahan");
    expect(enDict.workspace.changeOrderApprove).toBe("Approve Extra Fee");
    expect(localizeApiError("DESIGNATED_APPROVER_ONLY", "fallback", "en")).toContain(
      "designated final approver"
    );
    expect(localizeApiError("UNKNOWN_CODE", "Fallback msg", "en")).toBe("Fallback msg");

    expect(buildApprovalStatement({ versionLabel: "v2", actorName: "Budi", locale: "id" })).toBe(
      "Saya (Budi) menyetujui desain v2 sebagai versi final."
    );
    expect(buildApprovalStatement({ versionLabel: "v2", actorName: "Budi", locale: "en" })).toBe(
      "I (Budi) approve design v2 as the final version."
    );
  });

  it("enforces designated final approver, pin voting, and fix confirmation policies", () => {
    const approveBase = {
      project: { archived_at: null, final_approver_name: "Pak Bos" },
      latestVersion: { id: "v2", version_number: 2 },
      targetVersion: {
        id: "v2",
        version_number: 2,
        status: "in_review" as const,
        label: "v2",
      },
      actorRole: "client" as const,
      actorName: "Staf Desain",
      confirmName: "Staf Desain",
      agreed: true,
    };

    expect(() => assertCanApproveVersion(approveBase)).toThrow(PolicyError);
    expect(() =>
      assertCanApproveVersion({
        ...approveBase,
        actorName: "  pak bos ",
        confirmName: "PAK BOS",
      })
    ).not.toThrow();

    expect(() =>
      assertCanTogglePinVote({
        project: { archived_at: null },
        version: { status: "approved", label: "v2" },
        pin: { submitted_at: "2026-12-01T00:00:00Z" },
      })
    ).toThrowError(/di-ACC/);

    expect(() =>
      assertCanTogglePinVote({
        project: { archived_at: null },
        version: { status: "in_review", label: "v2" },
        pin: { submitted_at: null },
      })
    ).toThrowError(/vote/);

    expect(() =>
      assertCanVerifyPinFix({
        project: { archived_at: null },
        pin: { submitted_at: "2026-12-01T00:00:00Z", status: "open" },
        actorRole: "client",
      })
    ).toThrowError(/selesai/);

    expect(() =>
      assertCanVerifyPinFix({
        project: { archived_at: null },
        pin: { submitted_at: "2026-12-01T00:00:00Z", status: "resolved" },
        actorRole: "owner",
      })
    ).toThrowError(/Hanya klien/);
  });

  it("keeps Supabase auth email templates bilingual using Go .Data.locale branches", () => {
    const tplDir = path.resolve(process.cwd(), "supabase/templates");
    for (const file of [
      "confirm-signup.html",
      "magic-link.html",
      "reset-password.html",
      "change-email.html",
    ]) {
      const html = fs.readFileSync(path.join(tplDir, file), "utf8");
      expect(html).toContain('{{ if eq .Data.locale "en" }}');
      expect(html).toContain("{{ else }}");
      expect(html).toContain("{{ .ConfirmationURL }}");
    }
  });
});
