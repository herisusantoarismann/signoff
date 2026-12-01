import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, getDefaultNormalizer, render, screen } from "@testing-library/react";
import { DesignCanvas } from "@/components/organisms/DesignCanvas";
import { ThreadSidebar } from "@/components/organisms/ThreadSidebar";
import { createInitialDemoBundle } from "@/lib/demo/demo-store";
import type { ProjectActivityRecord } from "@/lib/domain/types";

const bundle = createInitialDemoBundle("client");
const frame = bundle.frames.find((f) => f.id === "demo-frame-v2-hero")!;
const framePins = bundle.pins.filter((p) => p.frame_id === frame.id);

type CanvasProps = React.ComponentProps<typeof DesignCanvas>;
function canvas(over: Partial<CanvasProps> = {}) {
  const props: CanvasProps = {
    frame,
    pins: framePins,
    selectedPinId: null,
    locked: false,
    tool: "pin",
    onToolChange: vi.fn(),
    hideResolved: false,
    onToggleHideResolved: vi.fn(),
    peekPreviousPins: false,
    canPeekPrevious: false,
    onTogglePeekPrevious: vi.fn(),
    onSelectPin: vi.fn(),
    onCreatePin: vi.fn(async () => undefined),
    ...over,
  };
  const utils = render(<DesignCanvas {...props} />);
  return { props, ...utils };
}
const rect = {
  left: 0,
  top: 0,
  width: 1000,
  height: 500,
  right: 1000,
  bottom: 500,
  x: 0,
  y: 0,
  toJSON: () => ({}),
};
function readySurface() {
  fireEvent.load(screen.getByAltText(frame.title));
  const surface = screen.getByTestId("canvas-surface");
  vi.spyOn(surface, "getBoundingClientRect").mockReturnValue(rect);
  return surface;
}
const pointer = (el: Element, type: string, x: number, y: number) =>
  fireEvent(el, new MouseEvent(type, { bubbles: true, clientX: x, clientY: y }));

let mqListeners: (() => void)[] = [];
let mobile = false;
beforeEach(() => {
  mobile = false;
  mqListeners = [];
  window.matchMedia = vi.fn(() => ({
    get matches() {
      return mobile;
    },
    addEventListener: (_: string, cb: () => void) => mqListeners.push(cb),
    removeEventListener: vi.fn(),
  })) as never;
});
afterEach(() => {
  // @ts-expect-error test cleanup
  delete window.visualViewport;
});

describe("DesignCanvas behaviour", () => {
  it("box tool: drag draws an area and opens the area composer", async () => {
    const { props } = canvas({ tool: "box" });
    const surface = readySurface();
    pointer(surface, "pointerdown", 100, 100);
    pointer(surface, "pointermove", 300, 200);
    pointer(surface, "pointerup", 300, 200);
    expect(screen.getByText("Catatan area")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Layout" }));
    expect(screen.getByRole("button", { name: "Layout" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.change(screen.getByPlaceholderText(/Tulis revisi spesifik/), {
      target: { value: "Rapikan grid" },
    });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Simpan" })));
    expect(props.onCreatePin).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "box",
        category: "layout",
        body: "Rapikan grid",
        xNorm: 0.1,
        yNorm: 0.2,
      })
    );
  });

  it("a failed save keeps the composer and the text (bug fix)", async () => {
    const onCreatePin = vi.fn(async () => {
      throw new Error("Versi sudah di-ACC");
    });
    canvas({ onCreatePin });
    const surface = readySurface();
    pointer(surface, "pointerup", 500, 250);
    fireEvent.change(screen.getByPlaceholderText(/Tulis revisi spesifik/), {
      target: { value: "Teks penting" },
    });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Simpan" })));
    expect(screen.getByPlaceholderText(/Tulis revisi spesifik/)).toHaveValue("Teks penting");
    expect(screen.getByRole("button", { name: "Simpan" })).toBeEnabled();
  });

  it("Batal closes the composer; Esc while typing closes it too", () => {
    canvas();
    const surface = readySurface();
    pointer(surface, "pointerup", 500, 250);
    fireEvent.click(screen.getByRole("button", { name: "Batal" }));
    expect(screen.queryByPlaceholderText(/Tulis revisi spesifik/)).toBeNull();
    pointer(surface, "pointerup", 500, 250);
    const ta = screen.getByPlaceholderText(/Tulis revisi spesifik/);
    ta.focus();
    fireEvent.keyDown(window, { key: "a" });
    expect(ta).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByPlaceholderText(/Tulis revisi spesifik/)).toBeNull();
  });

  it("holding Space pans the stage by dragging; releasing returns to the tool", () => {
    canvas();
    const surface = readySurface();
    fireEvent.keyDown(window, { code: "Space", key: " " });
    pointer(surface, "pointerdown", 200, 200);
    pointer(surface, "pointermove", 150, 120);
    pointer(surface, "pointerup", 150, 120);
    expect(screen.queryByPlaceholderText(/Tulis revisi spesifik/)).toBeNull();
    fireEvent.keyUp(window, { code: "Space", key: " " });
    fireEvent.keyUp(window, { code: "KeyA", key: "a" });
    pointer(surface, "pointerup", 500, 250);
    expect(screen.getByPlaceholderText(/Tulis revisi spesifik/)).toBeInTheDocument();
  });

  it("locked or not-yet-loaded canvases never open a composer; pin clicks select", () => {
    const { props, unmount } = canvas({ locked: true, lockedReason: "Langsung tayang" });
    const surface = readySurface();
    pointer(surface, "pointerup", 500, 250);
    expect(screen.queryByPlaceholderText(/Tulis revisi spesifik/)).toBeNull();
    const pinBtn = screen.getAllByRole("button", { name: /^Pin \d/ })[0];
    pointer(pinBtn, "pointerup", 1, 1);
    fireEvent.click(pinBtn);
    expect(props.onSelectPin).toHaveBeenCalled();
    unmount();

    canvas();
    pointer(screen.getByTestId("canvas-surface"), "pointerup", 500, 250); // image still loading
    expect(screen.queryByPlaceholderText(/Tulis revisi spesifik/)).toBeNull();
  });

  it("broken image offers a retry", () => {
    canvas();
    fireEvent.error(screen.getByAltText(frame.title));
    fireEvent.click(screen.getByRole("button", { name: "Muat ulang gambar" }));
    expect(screen.queryByRole("button", { name: "Muat ulang gambar" })).toBeNull();
  });

  it("fit-to-screen zoom and hide-resolved toggle", () => {
    const { props } = canvas();
    readySurface();
    fireEvent.click(screen.getByRole("button", { name: "Perbesar" }));
    fireEvent.click(screen.getByRole("button", { name: "Pas di layar" }));
    expect(screen.queryByText("125%")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Sembunyikan yang selesai/ }));
    expect(props.onToggleHideResolved).toHaveBeenCalledTimes(1);
  });

  it("hides resolved pins and shows ghost pins of the previous version", () => {
    const ghosts = bundle.pins.filter((p) => p.frame_id === "demo-frame-v1-hero");
    canvas({
      hideResolved: true,
      ghostPins: ghosts,
      peekPreviousPins: true,
      canPeekPrevious: true,
    });
    readySurface();
    expect(screen.getByRole("button", { name: /Tampilkan yang selesai/ })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    const labels = screen
      .getAllByRole("button", { name: /^Pin \d/ })
      .map((b) => b.getAttribute("aria-label"));
    expect(labels.some((l) => l?.includes("Selesai") && l.includes("Pin 3"))).toBe(false);
  });

  it("selecting a pin scrolls it into view", () => {
    const scrollTo = vi.fn();
    Element.prototype.scrollTo = scrollTo as never;
    const { rerender, props } = canvas();
    rerender(<DesignCanvas {...props} selectedPinId="demo-pin-2" focusTrigger={1} />);
    expect(scrollTo).toHaveBeenCalled();
    rerender(<DesignCanvas {...props} selectedPinId="missing" focusTrigger={2} />);
  });

  it("phones get a bottom-sheet composer above the keyboard and a compact toolbar", () => {
    mobile = true;
    const vvListeners: Record<string, () => void> = {};
    Object.defineProperty(window, "visualViewport", {
      configurable: true,
      value: {
        height: 400,
        offsetTop: 0,
        addEventListener: (t: string, cb: () => void) => {
          vvListeners[t] = cb;
        },
        removeEventListener: vi.fn(),
      },
    });
    const { props } = canvas();
    act(() => mqListeners.forEach((cb) => cb()));
    const surface = readySurface();
    fireEvent.click(screen.getByRole("button", { name: "Opsi tampilan lainnya" }));
    expect(screen.getByLabelText("Opsi tampilan")).toBeInTheDocument();
    pointer(surface, "pointerup", 500, 250);
    const sheet = document.body.querySelector("textarea")!;
    expect(sheet).toBeTruthy();
    act(() => vvListeners.resize?.());
    expect(screen.queryByLabelText("Alat kanvas")).toBeNull();
    fireEvent.change(sheet, { target: { value: "Dari HP" } });
    fireEvent.submit(sheet.closest("form")!);
    expect(props.onCreatePin).toHaveBeenCalledWith(expect.objectContaining({ body: "Dari HP" }));
  });

  it("switching frames closes an open composer", () => {
    const { rerender, props } = canvas();
    const surface = readySurface();
    pointer(surface, "pointerup", 500, 250);
    const other = bundle.frames.find((f) => f.id === "demo-frame-v2-mobile")!;
    rerender(<DesignCanvas {...props} frame={other} />);
    expect(screen.queryByPlaceholderText(/Tulis revisi spesifik/)).toBeNull();
  });
});

describe("ThreadSidebar behaviour", () => {
  const ownerBundle = createInitialDemoBundle("owner");
  const pins = ownerBundle.pins.filter((p) => p.frame_id === "demo-frame-v2-hero");
  type SidebarProps = React.ComponentProps<typeof ThreadSidebar>;
  function sidebar(over: Partial<SidebarProps> = {}) {
    const props: SidebarProps = {
      pins,
      activities: [],
      versionNotes: "",
      versionLabel: "v2",
      actorRole: "owner",
      actorGuestId: undefined,
      locked: false,
      selectedPinId: "demo-pin-3",
      onSelectPin: vi.fn(),
      onCopyPinLink: vi.fn(),
      onChangePinStatus: vi.fn(),
      onDeletePin: vi.fn(),
      onAddReply: vi.fn(async () => undefined),
      onEditComment: vi.fn(async () => undefined),
      onDeleteComment: vi.fn(),
      draftCount: 0,
      submittingDrafts: false,
      onSubmitDrafts: vi.fn(),
      mobileSheetOpen: false,
      onToggleMobileSheet: vi.fn(),
      ...over,
    } as SidebarProps;
    return { props, ...render(<ThreadSidebar {...props} />) };
  }

  it("keeps the typed reply when sending fails (bug fix) and clears it on success", async () => {
    const onAddReply = vi.fn(async () => {
      throw new Error("offline");
    });
    const { props, rerender } = sidebar({ onAddReply });
    const box = screen.getByPlaceholderText("Balas komentar...");
    fireEvent.change(box, { target: { value: "Siap, saya revisi" } });
    await act(async () => fireEvent.submit(box.closest("form")!));
    expect(box).toHaveValue("Siap, saya revisi");

    rerender(<ThreadSidebar {...props} onAddReply={vi.fn(async () => undefined)} />);
    await act(async () => fireEvent.submit(box.closest("form")!));
    expect(box).toHaveValue("");
    await act(async () => fireEvent.submit(box.closest("form")!)); // empty: ignored
  });

  it("edits own comment: failure keeps edit mode (bug fix), success closes it, blank is ignored; delete", async () => {
    const onEditComment = vi.fn(async () => {
      throw new Error("x");
    });
    const { props, rerender } = sidebar({ onEditComment });
    fireEvent.click(screen.getAllByRole("button", { name: "Edit" })[0]);
    const input = screen.getByDisplayValue(
      "Tombol + Tambah di kartu menu sudah diratakan dengan harga."
    );
    fireEvent.change(input, { target: { value: "Teks baru" } });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Simpan" })));
    expect(screen.getByDisplayValue("Teks baru")).toBeInTheDocument();

    rerender(<ThreadSidebar {...props} onEditComment={vi.fn(async () => undefined)} />);
    fireEvent.change(screen.getByDisplayValue("Teks baru"), { target: { value: "   " } });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Simpan" })));
    const raw = { normalizer: getDefaultNormalizer({ trim: false, collapseWhitespace: false }) };
    expect(screen.getByDisplayValue("   ", raw)).toBeInTheDocument();
    fireEvent.change(screen.getByDisplayValue("   ", raw), { target: { value: "Final" } });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Simpan" })));
    expect(screen.queryByDisplayValue("Final")).toBeNull();

    fireEvent.click(screen.getAllByRole("button", { name: "Hapus" })[0]);
    expect(props.onDeleteComment).toHaveBeenCalled();
  });

  it("filters: empty result offers reset", () => {
    sidebar();
    fireEvent.change(screen.getByLabelText("Filter kategori"), { target: { value: "bug" } });
    expect(screen.getByText(/Belum ada pin di filter ini/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reset filter" }));
    expect(screen.queryByText(/Belum ada pin di filter ini/)).toBeNull();
  });

  it("activity tab: readable sentences, notes, and 'load more' after 15 entries", () => {
    const acts: ProjectActivityRecord[] = Array.from({ length: 20 }, (_, i) => ({
      id: `a${i}`,
      project_id: "p",
      actor_name: "Budi",
      action_type: "pin_created",
      metadata: { pinNumber: i + 1 },
      created_at: new Date(Date.now() - i * 60_000).toISOString(),
    }));
    sidebar({ activities: acts, versionNotes: "Catatan v2" });
    fireEvent.click(screen.getByRole("button", { name: "Aktivitas" }));
    expect(screen.getAllByText("Catatan v2").length).toBeGreaterThan(0);
    expect(screen.getByText(/menambahkan Pin #1$/)).toBeInTheDocument();
    const before = screen.getAllByText(/menambahkan Pin #/).length;
    fireEvent.click(screen.getByRole("button", { name: "Muat lebih banyak" }));
    expect(screen.getAllByText(/menambahkan Pin #/).length).toBeGreaterThan(before);
    expect(screen.queryByRole("button", { name: "Muat lebih banyak" })).toBeNull();
  });

  it("client can reopen their resolved pin and delete their own draft", () => {
    const clientPins = createInitialDemoBundle("client").pins.filter(
      (p) => p.frame_id === "demo-frame-v2-hero"
    );
    const own = { ...clientPins[0], status: "resolved" as const };
    const draft = { ...clientPins[0], id: "draft-1", pin_number: 9, submitted_at: null };
    const { props, rerender } = sidebar({
      actorRole: "client",
      actorGuestId: own.author_session_id ?? undefined,
      pins: [own, draft],
      selectedPinId: own.id,
    });
    fireEvent.click(screen.getByRole("button", { name: /Buka lagi|Buka ulang/ }));
    expect(props.onChangePinStatus).toHaveBeenCalledWith(own.id, "open");
    rerender(<ThreadSidebar {...props} selectedPinId="draft-1" />);
    fireEvent.click(screen.getAllByRole("button", { name: /Hapus/ }).pop()!);
    expect(props.onDeletePin).toHaveBeenCalledWith("draft-1");
  });
});
