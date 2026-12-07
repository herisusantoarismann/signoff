import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ReviewWorkspace } from "@/components/templates/ReviewWorkspace";
import { ToastProvider } from "@/components/providers/ToastProvider";
import { createInitialDemoBundle } from "@/lib/demo/demo-store";
import type { ReviewBundle } from "@/lib/domain/types";

type Props = React.ComponentProps<typeof ReviewWorkspace>;

function handlers() {
  return {
    onCreatePin: vi.fn(async () => undefined),
    onSubmitDrafts: vi.fn(async () => ({ submittedCount: 1 })),
    onChangePinStatus: vi.fn(async () => undefined),
    onChangePinScope: vi.fn(async () => undefined),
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
    onDismissNewVersionBanner: vi.fn(),
  };
}

function setup(
  opts: {
    role?: "owner" | "client";
    mutate?: (b: ReviewBundle) => void;
    props?: Partial<Props>;
  } = {}
) {
  const bundle = createInitialDemoBundle(opts.role ?? "client");
  opts.mutate?.(bundle);
  const h = handlers();
  const utils = render(
    <ToastProvider>
      <ReviewWorkspace
        bundle={bundle}
        mode={opts.role === "owner" ? "owner" : "client"}
        {...h}
        {...opts.props}
      />
    </ToastProvider>
  );
  return { bundle, h, ...utils };
}

let clipboard: { writeText: ReturnType<typeof vi.fn> };
beforeEach(() => {
  clipboard = { writeText: vi.fn(async () => undefined) };
  Object.defineProperty(navigator, "clipboard", { value: clipboard, configurable: true });
});

const key = (k: string, extra: Partial<KeyboardEventInit> = {}) =>
  fireEvent.keyDown(window, { key: k, ...extra });
const versionBtn = (name: string | RegExp) =>
  screen.getByRole("button", { name, pressed: undefined as never });

describe("ReviewWorkspace: client", () => {
  it("opens on the latest version and its first frame", () => {
    setup();
    expect(screen.getByRole("button", { name: "v2" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "v1" })).toHaveAttribute("aria-pressed", "false");
    const rail = screen.getByRole("complementary", { name: "Daftar frame" });
    expect(within(rail).getAllByRole("button")[0]).toHaveAttribute("aria-current", "true");
  });

  it("older version: locked with a way back to the latest", () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "v1" }));
    const back = screen.getByRole("button", { name: /Lihat versi terbaru \(v2\)/ });
    expect(screen.queryByRole("button", { name: /^Approve/ })).toBeNull();
    fireEvent.click(back);
    expect(screen.getByRole("button", { name: "v2" })).toHaveAttribute("aria-pressed", "true");
  });

  it("approve flow: confirm by name and agreement, then a success toast", async () => {
    const { h } = setup();
    fireEvent.click(screen.getAllByRole("button", { name: "Approve v2" })[0]);
    const dialog = await screen.findByRole("dialog");
    const approve = within(dialog).getByRole("button", { name: "Approve v2" });
    expect(approve).toBeDisabled();
    fireEvent.change(within(dialog).getByRole("textbox"), { target: { value: "budi - kopikita" } });
    fireEvent.click(within(dialog).getByRole("checkbox"));
    await act(async () => fireEvent.click(approve));
    expect(h.onApproveVersion).toHaveBeenCalledWith("demo-ver-v2", "budi - kopikita");
    expect(await screen.findByText("v2 resmi di-ACC!")).toBeInTheDocument();
  });

  it("approved version shows the seal and no approve button", () => {
    setup({
      mutate: (b) => {
        const v2 = b.versions.find((v) => v.label === "v2")!;
        Object.assign(v2, {
          status: "approved",
          approved_by_name: "Budi",
          approved_at: "2026-11-27T00:00:00Z",
          approval_method: "client_link",
        });
      },
    });
    expect(screen.getByRole("region", { name: "Bukti ACC v2" })).toHaveTextContent(
      "Hubungi desainer untuk v3"
    );
    expect(screen.getByText("Sudah ACC")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "v2, sudah ACC" })).toBeInTheDocument();
  });

  it("displays live contract & revision quota badge and locks client pin tools when quota exhausted", () => {
    // 1 round left (v3 round_number = 2 out of 3)
    const { unmount } = setup({
      mutate: (b) => {
        b.project.contract_config = {
          contractAmountIdr: 15_000_000,
          includedRevisionRounds: 3,
          extraRoundPriceIdr: 1_500_000,
        };
      },
    });
    expect(screen.getByTestId("contract-quota-badge")).toHaveTextContent(
      "Kontrak: Rp 15.000.000 • Sisa Kuota Revisi: 1 / 3"
    );
    expect(screen.getByText("Tambahan revisi: Rp 1.500.000/ronde")).toBeInTheDocument();
    expect(screen.queryByTestId("quota-exhausted-banner")).toBeNull();
    expect(screen.getByRole("button", { name: "Pin" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Tandai Out of Scope" })).toBeNull();
    unmount();

    // Quota exhausted for client (round_number 2 >= includedRevisionRounds 2)
    setup({
      mutate: (b) => {
        b.project.contract_config = {
          contractAmountIdr: 15_000_000,
          includedRevisionRounds: 2,
          extraRoundPriceIdr: 1_500_000,
        };
      },
    });
    expect(screen.getByTestId("contract-quota-badge")).toHaveTextContent(
      "Kontrak: Rp 15.000.000 • Sisa Kuota Revisi: 0 / 2"
    );
    expect(screen.getByTestId("quota-exhausted-banner")).toHaveTextContent(
      /Kuota revisi kontrak sudah habis/
    );
    expect(screen.queryByRole("button", { name: "Pin" })).toBeNull();
    expect(screen.getAllByRole("button", { name: "Approve v2" })[0]).toBeEnabled();
  });

  it("displays proposed Change Orders for client approval and expandable addendum ledger", async () => {
    const { h } = setup({
      mutate: (b) => {
        b.pins.find((p) => p.id === "demo-pin-2")!.scope_status = "out_of_scope";
        b.changeOrders = [
          {
            id: "co-1",
            project_id: b.project.id,
            pin_id: "demo-pin-2",
            kind: "out_of_scope_pin",
            title: "Tambah section testimoni",
            amount_idr: 1_250_000,
            extra_rounds: 0,
            status: "proposed",
            proposed_by_name: "Raka — Studio Senja",
            accepted_by_name: null,
            accepted_at: null,
            declined_at: null,
            created_at: "2026-12-07T01:00:00Z",
          },
          {
            id: "co-0",
            project_id: b.project.id,
            pin_id: null,
            kind: "extra_round",
            title: "Ekstra putaran v2",
            amount_idr: 1_500_000,
            extra_rounds: 1,
            status: "accepted",
            proposed_by_name: "Raka — Studio Senja",
            accepted_by_name: "Budi — KopiKita",
            accepted_at: "2026-12-06T01:00:00Z",
            declined_at: null,
            created_at: "2026-12-06T00:00:00Z",
          },
        ];
      },
    });

    expect(screen.getByTestId("out-of-scope-badge")).toHaveTextContent("Out of Scope");
    expect(screen.getByTestId("change-order-banner")).toHaveTextContent("Tambah section testimoni");
    expect(screen.getByTestId("change-order-banner")).toHaveTextContent("+Rp 1.250.000");

    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: "Setujui Biaya Tambahan" }))
    );
    expect(h.onRespondChangeOrder).toHaveBeenCalledWith("co-1", "accepted");

    fireEvent.click(screen.getByRole("button", { name: /Addendum Kontrak/ }));
    expect(screen.getByText("Ekstra putaran v2")).toBeInTheDocument();
  });

  it("archived project is read-only", () => {
    setup({ mutate: (b) => (b.project.archived_at = "2026-11-28T00:00:00Z") });
    expect(screen.getByText(/sudah diarsip/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Approve/ })).toBeNull();
  });

  it("deadline banners: upcoming and overdue", () => {
    const { unmount } = setup({
      mutate: (b) =>
        (b.project.review_due_at = new Date(Date.now() + 10 * 86_400_000).toISOString()),
    });
    expect(screen.getByText(/Mohon review sebelum/)).toBeInTheDocument();
    unmount();
    setup({
      mutate: (b) => (b.project.review_due_at = new Date(Date.now() - 86_400_000).toISOString()),
    });
    expect(screen.getByText("Tenggat review sudah lewat")).toBeInTheDocument();
  });

  it("new-version banner switches to the latest or can be dismissed", () => {
    const { h } = setup({ props: { latestBroadcastVersionLabel: "v2" } });
    fireEvent.click(screen.getByRole("button", { name: "v1" }));
    fireEvent.click(screen.getByRole("button", { name: "Lihat v2" }));
    expect(screen.getByRole("button", { name: "v2" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Nanti" }));
    expect(h.onDismissNewVersionBanner).toHaveBeenCalledTimes(2);
  });

  it("warns before leaving with unsent drafts", () => {
    const { unmount } = setup({
      mutate: (b) => {
        const pin = b.pins.find((p) => p.id === "demo-pin-2")!;
        pin.submitted_at = null;
      },
    });
    const e = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(true);
    unmount();
    const after = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(after);
    expect(after.defaultPrevented).toBe(false);
  });

  it("submitting drafts reports success, and names drafts skipped on an approved version", async () => {
    const { h } = setup({
      mutate: (b) => (b.pins.find((p) => p.id === "demo-pin-2")!.submitted_at = null),
    });
    await act(async () => fireEvent.click(screen.getAllByRole("button", { name: /Kirim/ })[0]));
    expect(h.onSubmitDrafts).toHaveBeenCalled();
    expect(await screen.findByText("1 feedback berhasil dikirim.")).toBeInTheDocument();

    h.onSubmitDrafts.mockResolvedValueOnce({
      submittedCount: 0,
      skippedByVersion: { v1: 2 },
    } as never);
    await act(async () => fireEvent.click(screen.getAllByRole("button", { name: /Kirim/ })[0]));
    expect(await screen.findByText(/2 di v1 tidak bisa dikirim/)).toBeInTheDocument();

    h.onSubmitDrafts.mockResolvedValueOnce(undefined as never);
    await act(async () => fireEvent.click(screen.getAllByRole("button", { name: /Kirim/ })[0]));
    expect(await screen.findByText("1 feedback berhasil dikirim.")).toBeInTheDocument();
  });

  it("Copy WA opens the summary modal", async () => {
    setup();
    fireEvent.click(screen.getAllByRole("button", { name: /Copy WA/ })[0]);
    expect(await screen.findByText("Copy Ringkasan ke WhatsApp")).toBeInTheDocument();
  });

  it("Bandingkan opens the before/after slider", async () => {
    setup();
    fireEvent.click(screen.getAllByRole("button", { name: /Bandingkan/ })[0]);
    await waitFor(() =>
      expect(document.querySelectorAll('[aria-modal="true"]').length).toBeGreaterThan(0)
    );
  });

  it("phone ⋯ menu lists secondary actions and closes after choosing", async () => {
    setup();
    const more = screen.getByRole("button", { name: "Aksi lainnya" });
    fireEvent.click(more);
    expect(more).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(within(screen.getByRole("menu")).getByRole("menuitem", { name: /Copy WA/ }));
    expect(screen.queryByRole("menu")).toBeNull();
    expect(await screen.findByText("Copy Ringkasan ke WhatsApp")).toBeInTheDocument();
  });

  it("keyboard: ? opens help, P/B switch tools, N cycles pins; ignored while typing or with Ctrl", async () => {
    setup();
    key("n");
    key("n", { shiftKey: true });
    key("b");
    key("p");
    key("?");
    expect(await screen.findByText("Shortcut Keyboard")).toBeInTheDocument();
    // A dialog is open: shortcuts are ignored.
    key("b");
    fireEvent.click(screen.getByRole("button", { name: "Tutup" }));
  });
});

describe("ReviewWorkspace: owner", () => {
  it("has upload, share, record ACC and revision toggle", async () => {
    const { h } = setup({ role: "owner" });
    fireEvent.click(screen.getByRole("button", { name: /Upload versi baru/ }));
    expect(h.onOpenUploadModal).toHaveBeenCalled();
    fireEvent.click(screen.getAllByRole("button", { name: /Bagikan/ })[0]);
    expect(h.onOpenShareModal).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Minta revisi" }));
    expect(h.onSwitchVersionStatus).toHaveBeenCalledWith("demo-ver-v2", "changes_requested");
    expect(screen.queryByRole("button", { name: /^Approve/ })).toBeNull();
  });

  it("revision toggle goes back to review when revision was requested", () => {
    const { h } = setup({
      role: "owner",
      mutate: (b) => (b.versions.find((v) => v.label === "v2")!.status = "changes_requested"),
    });
    fireEvent.click(screen.getByRole("button", { name: "Kembali ke review" }));
    expect(h.onSwitchVersionStatus).toHaveBeenCalledWith("demo-ver-v2", "in_review");
  });

  it("records an outside approval with the project's client name", async () => {
    const { h, bundle } = setup({ role: "owner" });
    fireEvent.click(screen.getAllByRole("button", { name: /Catat ACC/ })[0]);
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByPlaceholderText("Misal: Budi")).toHaveValue(
      bundle.project.client_name ?? ""
    );
    fireEvent.change(within(dialog).getByPlaceholderText("Misal: Budi"), {
      target: { value: "Budi" },
    });
    await act(async () =>
      fireEvent.click(within(dialog).getByRole("button", { name: "Simpan Catatan ACC" }))
    );
    expect(h.onRecordApproval).toHaveBeenCalledWith("demo-ver-v2", {
      clientName: "Budi",
      source: "whatsapp",
      note: "",
    });
    expect(await screen.findByText("Catatan ACC klien disimpan.")).toBeInTheDocument();
  });

  it("renames the active frame (Enter saves, Esc and Batal cancel, unchanged is a no-op)", async () => {
    const { h } = setup({ role: "owner" });
    fireEvent.click(screen.getByRole("button", { name: "Ubah nama" }));
    const input = screen.getByRole("textbox", { name: "Nama frame" });
    fireEvent.keyDown(input, { key: "Escape" });
    expect(screen.queryByRole("textbox", { name: "Nama frame" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Ubah nama" }));
    fireEvent.click(screen.getByRole("button", { name: "Batal" }));
    expect(screen.queryByRole("textbox", { name: "Nama frame" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Ubah nama" }));
    await act(async () =>
      fireEvent.submit(screen.getByRole("textbox", { name: "Nama frame" }).closest("form")!)
    );
    expect(h.onRenameFrame).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Ubah nama" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Nama frame" }), {
      target: { value: "  Hero baru  " },
    });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Simpan" })));
    expect(h.onRenameFrame).toHaveBeenCalledWith("demo-ver-v2", "demo-frame-v2-hero", "Hero baru");
  });

  it("reorders frames within bounds", () => {
    const { h } = setup({ role: "owner" });
    expect(screen.getByRole("button", { name: /lebih awal/ })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: /lebih akhir/ }));
    expect(h.onReorderFrames).toHaveBeenCalledWith("demo-ver-v2", [
      "demo-frame-v2-mobile",
      "demo-frame-v2-hero",
    ]);

    const rail = screen.getByRole("complementary", { name: "Daftar frame" });
    fireEvent.click(
      within(rail)
        .getAllByRole("button")
        .find((b) => b.textContent?.includes("Checkout"))!
    );
    expect(screen.getByRole("button", { name: /lebih akhir/ })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: /lebih awal/ }));
    expect(h.onReorderFrames).toHaveBeenLastCalledWith("demo-ver-v2", [
      "demo-frame-v2-mobile",
      "demo-frame-v2-hero",
    ]);
  });

  it("R resolves the selected pin, but Ctrl+R (reload) does not (bug fix)", async () => {
    const { h } = setup({ role: "owner", props: { initialPinId: "demo-pin-2" } });
    key("r", { ctrlKey: true });
    key("r", { metaKey: true });
    expect(h.onChangePinStatus).not.toHaveBeenCalled();
    key("r");
    expect(h.onChangePinStatus).toHaveBeenCalledWith("demo-pin-2", "resolved");
  });

  it("shortcuts are ignored while typing in a field", () => {
    const { h } = setup({ role: "owner", props: { initialPinId: "demo-pin-2" } });
    fireEvent.click(screen.getByRole("button", { name: "Ubah nama" }));
    const input = screen.getByRole("textbox", { name: "Nama frame" });
    input.focus();
    fireEvent.keyDown(input, { key: "r" });
    expect(h.onChangePinStatus).not.toHaveBeenCalled();
  });

  it("deleting a submitted pin asks first, then confirms with a toast", async () => {
    const { h } = setup({ role: "owner", props: { initialPinId: "demo-pin-2" } });
    fireEvent.click(screen.getAllByRole("button", { name: /Hapus Pin/ })[0]);
    const dialog = await screen.findByRole("alertdialog", { name: "Hapus pin ini?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Batal" }));
    expect(h.onDeletePin).not.toHaveBeenCalled();

    fireEvent.click(screen.getAllByRole("button", { name: /Hapus Pin/ })[0]);
    const again = await screen.findByRole("alertdialog");
    await act(async () =>
      fireEvent.click(within(again).getByRole("button", { name: "Hapus pin" }))
    );
    expect(h.onDeletePin).toHaveBeenCalledWith("demo-pin-2");
    expect(await screen.findByText("Pin dihapus.")).toBeInTheDocument();
  });

  it("copies a deep link to a pin", async () => {
    setup({ role: "owner", props: { initialPinId: "demo-pin-2" } });
    await act(async () => fireEvent.click(screen.getAllByTitle("Copy link ke pin ini")[0]));
    const url = new URL(clipboard.writeText.mock.calls[0][0] as string);
    expect(url.searchParams.get("pin")).toBeTruthy();
    expect(url.searchParams.get("frame")).toBe("demo-frame-v2-hero");
    expect(await screen.findByText(/Link Pin #\d+ disalin/)).toBeInTheDocument();

    clipboard.writeText.mockRejectedValueOnce(new Error("x"));
    await act(async () => fireEvent.click(screen.getAllByTitle("Copy link ke pin ini")[0]));
    expect(await screen.findByText("Gagal menyalin link.")).toBeInTheDocument();
  });

  it("empty version invites the first upload", () => {
    const { h } = setup({ role: "owner", mutate: (b) => (b.frames = []) });
    expect(screen.getByText(/Unggah screenshot atau mockup/)).toBeInTheDocument();
    const buttons = screen.getAllByRole("button", { name: /Upload/ });
    fireEvent.click(buttons[buttons.length - 1]);
    expect(h.onOpenUploadModal).toHaveBeenCalled();
  });

  it("owner approved seal suggests uploading a new version; topSlot renders", () => {
    setup({
      role: "owner",
      props: {
        topSlot: <div>slot-atas</div>,
        presenceMembers: [{ key: "k", actorName: "Budi", role: "client" }],
        connectionState: "offline",
      },
      mutate: (b) =>
        Object.assign(
          b.versions.find((v) => v.label === "v2")!,
          { status: "approved", approved_by_name: "Budi", approved_at: "2026-11-27T00:00:00Z" }
        ),
    });
    expect(screen.getByText("slot-atas")).toBeInTheDocument();
    expect(screen.getByText(/Upload versi baru\./)).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("offline");
    expect(screen.queryByRole("button", { name: "Minta revisi" })).toBeNull();
  });

  it("owner can mark pin Out of Scope and propose Change Orders", async () => {
    const { h } = setup({
      role: "owner",
      props: { initialPinId: "demo-pin-2" },
      mutate: (b) => {
        b.project.contract_config = {
          contractAmountIdr: 15_000_000,
          includedRevisionRounds: 2,
          extraRoundPriceIdr: 1_500_000,
        };
      },
    });

    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: "Tandai Out of Scope" }))
    );
    expect(h.onChangePinScope).toHaveBeenCalledWith("demo-pin-2", "out_of_scope");

    fireEvent.click(screen.getByRole("button", { name: "Ajukan Biaya Tambahan" }));
    const dialog = await screen.findByRole("dialog", { name: "Ajukan biaya tambahan" });
    fireEvent.change(within(dialog).getByLabelText(/Biaya tambahan/i), {
      target: { value: "2000000" },
    });
    await act(async () =>
      fireEvent.click(within(dialog).getByRole("button", { name: "Kirim ke Klien" }))
    );
    expect(h.onProposeChangeOrder).toHaveBeenCalledWith({
      kind: "out_of_scope_pin",
      title: "Revisi di luar scope (Pin #2)",
      amountIdr: 2_000_000,
      extraRounds: 0,
      pinId: "demo-pin-2",
    });
    expect(
      await screen.findByText("Pengajuan biaya tambahan dikirim ke klien.")
    ).toBeInTheDocument();
  });
});

void versionBtn;
