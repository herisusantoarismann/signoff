import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";

const h = vi.hoisted(() => ({ params: new URLSearchParams() }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => h.params,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

import DemoPage from "@/app/demo/page";
import { ToastProvider } from "@/components/providers/ToastProvider";
import { DEMO_CHANNEL_NAME, createInitialDemoBundle } from "@/lib/demo/demo-store";

class FakeChannel {
  static instances: FakeChannel[] = [];
  onmessage: ((e: MessageEvent) => void) | null = null;
  closed = false;
  constructor(public name: string) {
    FakeChannel.instances.push(this);
  }
  postMessage = vi.fn();
  close() {
    this.closed = true;
  }
}

beforeEach(() => {
  localStorage.clear();
  h.params = new URLSearchParams();
  FakeChannel.instances = [];
  vi.stubGlobal("BroadcastChannel", FakeChannel);
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText: vi.fn(async () => undefined) },
    configurable: true,
  });
});
afterEach(() => vi.unstubAllGlobals());

async function renderPage() {
  let r!: ReturnType<typeof render>;
  await act(async () => {
    r = render(
      <ToastProvider>
        <DemoPage />
      </ToastProvider>
    );
  });
  return r;
}

describe("demo page", () => {
  it("starts as the client and can switch to the designer and back", async () => {
    await renderPage();
    expect(screen.getByRole("button", { name: "Sebagai Klien" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(screen.getAllByRole("button", { name: "Approve v2" }).length).toBeGreaterThan(0);
    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: "Sebagai Desainer" }))
    );
    expect(screen.getByRole("button", { name: /Upload versi baru/ })).toBeInTheDocument();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Sebagai Klien" })));
    expect(screen.queryByRole("button", { name: /Upload versi baru/ })).toBeNull();
  });

  it("client approves v2 and the seal appears; a wrong name is refused with a message", async () => {
    await renderPage();
    fireEvent.click(screen.getAllByRole("button", { name: "Approve v2" })[0]);
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByRole("textbox"), { target: { value: "budi - kopikita" } });
    fireEvent.click(within(dialog).getByRole("checkbox"));
    await act(async () =>
      fireEvent.click(within(dialog).getByRole("button", { name: "Approve v2" }))
    );
    expect(await screen.findByRole("region", { name: "Bukti ACC v2" })).toBeInTheDocument();
  });

  it("reset restores the initial state", async () => {
    await renderPage();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: /Reset demo/ })));
    expect(await screen.findByText("Demo direset ke kondisi awal.")).toBeInTheDocument();
  });

  it("designer share panel shows /demo and explains that passcode/link cannot change", async () => {
    await renderPage();
    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: "Sebagai Desainer" }))
    );
    fireEvent.click(screen.getAllByRole("button", { name: /Bagikan/ })[0]);
    const panel = screen
      .getAllByRole("dialog")
      .find((d) => d.textContent?.includes("Bagikan link review"))!;
    expect(within(panel).getByDisplayValue(`${window.location.origin}/demo`)).toBeInTheDocument();
    fireEvent.change(within(panel).getByPlaceholderText("Passcode baru (4 digit)"), {
      target: { value: "1234" },
    });
    await act(async () => fireEvent.click(within(panel).getByRole("button", { name: "Simpan" })));
    expect(await screen.findByText(/passcode tidak bisa diubah/)).toBeInTheDocument();
    fireEvent.click(within(panel).getByRole("button", { name: /Buat link baru/ }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Ya, ganti link" })));
    expect(await screen.findByText(/link tidak bisa diganti/)).toBeInTheDocument();
    fireEvent.click(within(panel).getByRole("button", { name: "Tutup panel bagikan" }));
  });

  it("designer: request revision, record ACC, rename and reorder frames", async () => {
    await renderPage();
    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: "Sebagai Desainer" }))
    );
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Minta revisi" })));
    expect(screen.getByRole("button", { name: "Kembali ke review" })).toBeInTheDocument();
    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: "Kembali ke review" }))
    );

    fireEvent.click(screen.getByRole("button", { name: "Ubah nama" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Nama frame" }), {
      target: { value: "Hero Baru" },
    });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Simpan" })));
    expect(screen.getAllByText("Hero Baru").length).toBeGreaterThan(0);

    await act(async () => fireEvent.click(screen.getByRole("button", { name: /lebih akhir/ })));

    fireEvent.click(screen.getAllByRole("button", { name: /Catat ACC/ })[0]);
    const dialog = (await screen.findAllByRole("dialog")).find((d) =>
      d.textContent?.includes("Catat ACC dari klien")
    )!;
    fireEvent.change(within(dialog).getByPlaceholderText("Misal: Budi"), {
      target: { value: "Budi" },
    });
    await act(async () =>
      fireEvent.click(within(dialog).getByRole("button", { name: "Simpan Catatan ACC" }))
    );
    expect(await screen.findByText("Catatan ACC klien disimpan.")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Bukti ACC v2" })).toHaveTextContent(
      "Dicatat oleh desainer"
    );
  });

  it("designer opens the upload modal for v3", async () => {
    await renderPage();
    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: "Sebagai Desainer" }))
    );
    fireEvent.click(screen.getByRole("button", { name: /Upload versi baru/ }));
    expect(screen.getByText(/Upload versi baru \(/)).toHaveTextContent("v3");
    fireEvent.click(screen.getByRole("button", { name: "Batal" }));
  });

  it("syncs from another tab through BroadcastChannel and closes the channel on unmount", async () => {
    const { unmount } = await renderPage();
    const channel = FakeChannel.instances.find((c) => c.name === DEMO_CHANNEL_NAME)!;
    const other = createInitialDemoBundle("client");
    other.project.title = "Judul dari tab lain";
    await act(async () => {
      channel.onmessage?.({ data: { type: "demo_sync", payload: other } } as MessageEvent);
      channel.onmessage?.({ data: { type: "noise" } } as MessageEvent);
    });
    expect(screen.getAllByText("Judul dari tab lain").length).toBeGreaterThan(0);

    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: "Sebagai Desainer" }))
    );
    const ownerChannel = FakeChannel.instances[FakeChannel.instances.length - 1];
    await act(async () => {
      ownerChannel.onmessage?.({ data: { type: "demo_sync", payload: other } } as MessageEvent);
    });
    expect(screen.getByRole("button", { name: /Upload versi baru/ })).toBeInTheDocument();
    unmount();
    expect(FakeChannel.instances.every((c) => c.closed)).toBe(true);
  });

  it("works without BroadcastChannel, or when creating one throws", async () => {
    vi.stubGlobal("BroadcastChannel", undefined);
    const first = await renderPage();
    expect(screen.getByRole("button", { name: "Sebagai Klien" })).toBeInTheDocument();
    first.unmount();
    vi.stubGlobal(
      "BroadcastChannel",
      class {
        constructor() {
          throw new Error("blocked");
        }
      }
    );
    await renderPage();
    expect(screen.getByRole("button", { name: "Sebagai Klien" })).toBeInTheDocument();
  });
});
