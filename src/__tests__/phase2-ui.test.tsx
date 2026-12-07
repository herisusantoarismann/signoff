import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ReviewWorkspace } from "@/components/templates/ReviewWorkspace";
import { BeforeAfterSlider } from "@/components/organisms/BeforeAfterSlider";
import { ToastProvider } from "@/components/providers/ToastProvider";
import { LocaleProvider } from "@/components/providers/LocaleProvider";
import { createInitialDemoBundle } from "@/lib/demo/demo-store";
import AnalyticsPage from "@/app/analytics/page";

const navMocks = vi.hoisted(() => ({
  replace: vi.fn(),
  push: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => navMocks,
}));

function baseHandlers() {
  return {
    onCreatePin: vi.fn(async () => undefined),
    onSubmitDrafts: vi.fn(async () => ({ submittedCount: 1 })),
    onChangePinStatus: vi.fn(async () => undefined),
    onChangePinScope: vi.fn(async () => undefined),
    onTogglePinVote: vi.fn(async () => undefined),
    onVerifyPinFix: vi.fn(async () => undefined),
    onProposeChangeOrder: vi.fn(async () => undefined),
    onRespondChangeOrder: vi.fn(async () => undefined),
    onDeletePin: vi.fn(async () => undefined),
    onAddReply: vi.fn(async () => undefined),
    onEditComment: vi.fn(async () => undefined),
    onDeleteComment: vi.fn(async () => undefined),
    onApproveVersion: vi.fn(async () => undefined),
    onRecordApproval: vi.fn(async () => undefined),
    onOpenUploadModal: vi.fn(),
    onOpenShareModal: vi.fn(),
    onSwitchVersionStatus: vi.fn(async () => undefined),
    onRenameFrame: vi.fn(async () => undefined),
    onReorderFrames: vi.fn(async () => undefined),
  };
}

describe("Phase 2.3–2.7 UI integration (Kanban, Upvote, Approver, PDF, Ghost Fix, Diff, Analytics)", () => {
  beforeEach(() => {
    navMocks.replace.mockReset();
    navMocks.push.mockReset();
    navMocks.refresh.mockReset();
  });

  it("toggles Canvas ↔ Kanban, triggers pin upvote (+1) and owner status moves", async () => {
    const bundle = createInitialDemoBundle("owner");
    bundle.pins.forEach((p) => {
      p.vote_count = 2;
      p.viewer_has_voted = false;
    });
    const h = baseHandlers();

    render(
      <ToastProvider>
        <ReviewWorkspace bundle={bundle} mode="owner" {...h} />
      </ToastProvider>
    );

    fireEvent.click(screen.getByRole("button", { name: "Kanban" }));
    const board = await screen.findByTestId("kanban-board");
    expect(within(board).getByText("Open")).toBeInTheDocument();
    expect(within(board).getByText("Dikerjakan")).toBeInTheDocument();
    expect(within(board).getByText("Selesai")).toBeInTheDocument();

    // Upvote (+1) on first Kanban card
    await act(async () =>
      fireEvent.click(within(board).getAllByRole("button", { name: /Vote pin/ })[0])
    );
    expect(h.onTogglePinVote).toHaveBeenCalledWith("demo-pin-2");

    // Owner moves card to Selesai
    await act(async () =>
      fireEvent.click(within(board).getAllByRole("button", { name: "→ Selesai" })[0])
    );
    expect(h.onChangePinStatus).toHaveBeenCalled();

    // Clicking Kanban card jumps back to Canvas
    fireEvent.click(within(board).getByText("#2"));
    expect(screen.queryByTestId("kanban-board")).toBeNull();
  });

  it("restricts Approve button when Designated Final Approver does not match viewer", () => {
    const bundle = createInitialDemoBundle("client");
    bundle.project.final_approver_name = "Pak Direktur";
    const h = baseHandlers();

    render(
      <ToastProvider>
        <ReviewWorkspace bundle={bundle} mode="client" {...h} />
      </ToastProvider>
    );

    expect(screen.getByTestId("designated-approver-pill")).toHaveTextContent(
      "PIC ACC: Pak Direktur"
    );
    expect(screen.getAllByRole("button", { name: "Approve v2" })[0]).toBeDisabled();
  });

  it("opens Sign-Off Certificate & Revision Report PDF modal from ACC Seal and calls window.print", async () => {
    const printSpy = vi.fn();
    vi.stubGlobal("print", printSpy);

    const bundle = createInitialDemoBundle("client");
    bundle.project.contract_config = { contractAmountIdr: 15_000_000, includedRevisionRounds: 3 };
    bundle.pins[0].client_verified_at = "2026-11-26T09:00:00Z";
    bundle.pins[0].client_verified_by_name = "Budi — KopiKita";
    const v2 = bundle.versions.find((v) => v.label === "v2")!;
    Object.assign(v2, {
      status: "approved",
      approved_by_name: "Budi — KopiKita",
      approved_at: "2026-11-27T00:00:00Z",
      approval_statement: "Saya (Budi — KopiKita) menyetujui desain v2 sebagai versi final.",
      approval_method: "client_link",
    });
    bundle.changeOrders = [
      {
        id: "co-acc-1",
        project_id: bundle.project.id,
        pin_id: null,
        kind: "extra_round",
        title: "Addendum Banner Ramadhan",
        amount_idr: 1_000_000,
        extra_rounds: 1,
        status: "accepted",
        proposed_by_name: "Raka",
        accepted_by_name: "Budi — KopiKita",
        accepted_at: "2026-11-26T12:00:00Z",
        declined_at: null,
        created_at: "2026-11-26T11:00:00Z",
      },
    ];

    render(
      <ToastProvider>
        <ReviewWorkspace bundle={bundle} mode="client" {...baseHandlers()} />
      </ToastProvider>
    );

    fireEvent.click(screen.getByRole("button", { name: "Export PDF" }));
    const dialog = await screen.findByRole("dialog", {
      name: /Sertifikat Persetujuan Desain/i,
    });
    expect(dialog).toHaveTextContent("Addendum Banner Ramadhan");
    expect(dialog).toHaveTextContent("+Rp 1.000.000");

    fireEvent.click(within(dialog).getByRole("button", { name: /Cetak \/ Simpan sebagai PDF/ }));
    expect(printSpy).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });

  it("supports Client Fix Confirmation (Sudah OK / Belum) on resolved ghost pins in Intip Pin v1", async () => {
    const bundle = createInitialDemoBundle("client");
    const h = baseHandlers();

    render(
      <ToastProvider>
        <ReviewWorkspace bundle={bundle} mode="client" {...h} />
      </ToastProvider>
    );

    // Wait for canvas image load event so pins/ghost pins mount
    const img = screen.getByAltText("01. Hero & Menu Desktop");
    fireEvent.load(img);

    fireEvent.click(screen.getByRole("button", { name: "Intip Pin v1" }));
    const ghostBtn = await screen.findByRole("button", { name: /Intip Pin #1/ });
    fireEvent.click(ghostBtn);

    await act(async () => fireEvent.click(screen.getByRole("button", { name: "✓ Sudah OK" })));
    expect(h.onVerifyPinFix).toHaveBeenCalledWith("demo-pin-1", "confirmed");

    // Open again and reject with optional note
    fireEvent.click(ghostBtn);
    fireEvent.change(screen.getByPlaceholderText(/Catatan kenapa belum sesuai/), {
      target: { value: "Masih terlalu mepet" },
    });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "✗ Belum" })));
    expect(h.onVerifyPinFix).toHaveBeenCalledWith("demo-pin-1", "rejected", "Masih terlalu mepet");
  });

  it("shows aspect-ratio mismatch message when toggling Visual Diff on BeforeAfterSlider", async () => {
    const bundle = createInitialDemoBundle("client");
    // Give v1 hero vs v2 hero incompatible aspect ratios (desktop vs phone)
    bundle.frames[0].width_px = 1280;
    bundle.frames[0].height_px = 800;
    bundle.frames[2].width_px = 390;
    bundle.frames[2].height_px = 844;

    render(
      <BeforeAfterSlider
        open={true}
        versions={bundle.versions}
        frames={bundle.frames}
        initialFrameTitle="01. Hero & Menu Desktop"
        onClose={() => undefined}
      />
    );

    const beforeImg = screen.getByAltText("Before v1") as HTMLImageElement;
    const afterImg = screen.getByAltText("After v2") as HTMLImageElement;
    Object.defineProperty(beforeImg, "complete", { value: true });
    Object.defineProperty(beforeImg, "naturalWidth", { value: 1280 });
    Object.defineProperty(beforeImg, "naturalHeight", { value: 800 });
    Object.defineProperty(afterImg, "complete", { value: true });
    Object.defineProperty(afterImg, "naturalWidth", { value: 390 });
    Object.defineProperty(afterImg, "naturalHeight", { value: 844 });

    fireEvent.click(screen.getByRole("button", { name: /Tunjukkan Perubahan/ }));
    expect(await screen.findByTestId("diff-status-message")).toHaveTextContent(
      "Ukuran frame berbeda, diff tidak tersedia"
    );
  });

  it("renders /analytics page KPI cards & category bars and handles 401 redirect", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url === "/api/account") {
        return new Response(JSON.stringify({ studio_name: "Studio Senja" }), { status: 200 });
      }
      return new Response(
        JSON.stringify({
          analytics: {
            totalProjects: 4,
            approvedProjects: 3,
            activeProjects: 2,
            avgDaysToApproval: 3.5,
            avgRevisionRounds: 1.8,
            totalSubmittedPins: 20,
            outOfScopePins: 4,
            outOfScopeSharePct: 20,
            totalContractValueIdr: 45_000_000,
            acceptedChangeOrderTotalIdr: 3_000_000,
            topCategories: [{ category: "layout", count: 10, sharePct: 50 }],
          },
        }),
        { status: 200 }
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    await act(async () => {
      render(
        <LocaleProvider>
          <AnalyticsPage />
        </LocaleProvider>
      );
    });

    expect(await screen.findByText("Analitik Bisnis & Revisi")).toBeInTheDocument();
    expect(screen.getByText("3.5 hari")).toBeInTheDocument();
    expect(screen.getByText("20%")).toBeInTheDocument();
    expect(screen.getByText("Rp 48.000.000")).toBeInTheDocument();
    expect(screen.getByText("10 (50%)")).toBeInTheDocument();

    // 401 redirects cleanly
    fetchMock.mockResolvedValueOnce(new Response("{}", { status: 401 }));
    const { unmount } = render(
      <LocaleProvider>
        <AnalyticsPage />
      </LocaleProvider>
    );
    await waitFor(() => expect(navMocks.replace).toHaveBeenCalledWith("/login?next=/analytics"));
    unmount();
    vi.unstubAllGlobals();
  });
});
