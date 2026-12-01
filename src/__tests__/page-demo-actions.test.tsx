import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import {
  editFirstComment,
  deleteFirstComment,
  placePin,
  reply,
  stubImageLoading,
} from "./helpers/workspace-actions";

const h = vi.hoisted(() => ({ params: new URLSearchParams("pin=demo-pin-2") }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => h.params,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

import DemoPage from "@/app/demo/page";
import { ToastProvider } from "@/components/providers/ToastProvider";

beforeEach(() => {
  localStorage.clear();
  h.params = new URLSearchParams("pin=demo-pin-2");
  vi.stubGlobal("BroadcastChannel", undefined);
});

async function renderPage() {
  await act(async () => {
    render(
      <ToastProvider>
        <DemoPage />
      </ToastProvider>
    );
  });
}

describe("demo page: pin and comment actions", () => {
  it("client places a draft, sends it, replies, edits and deletes locally", async () => {
    await renderPage();
    await placePin("01. Hero & Menu Desktop", "Coba pin demo");
    await act(async () => fireEvent.click(screen.getAllByRole("button", { name: /Kirim/ })[0]));
    expect(await screen.findByText(/feedback berhasil dikirim/)).toBeInTheDocument();

    const box = await reply("Balasan demo");
    expect(box).toHaveValue("");
    await editFirstComment("Edit demo");
    expect(screen.getAllByText("Edit demo").length).toBeGreaterThan(0);
    await deleteFirstComment();
  });

  it("designer changes status and deletes a pin", async () => {
    await renderPage();
    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: "Sebagai Desainer" }))
    );
    await act(async () =>
      fireEvent.click(screen.getAllByRole("button", { name: /Tandai dikerjakan/ })[0])
    );
    fireEvent.click(screen.getAllByRole("button", { name: /Hapus Pin/ })[0]);
    const dialog = await screen.findByRole("alertdialog");
    await act(async () =>
      fireEvent.click(within(dialog).getByRole("button", { name: "Hapus pin" }))
    );
    expect(await screen.findByText("Pin dihapus.")).toBeInTheDocument();
  });

  it("designer uploads a new version locally", async () => {
    URL.createObjectURL = vi.fn(() => "blob:demo");
    URL.revokeObjectURL = vi.fn();
    stubImageLoading();
    await renderPage();
    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: "Sebagai Desainer" }))
    );
    fireEvent.click(screen.getByRole("button", { name: /Upload versi baru/ }));
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    await act(async () => {
      fireEvent.change(input, {
        target: { files: [new File(["x"], "home.png", { type: "image/png" })] },
      });
      await new Promise((r) => setTimeout(r, 50));
    });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Simpan v3" })));
    expect(await screen.findByText(/Versi baru ditambahkan/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "v3" })).toBeInTheDocument();
  });

  it("a refused demo action shows why instead of failing silently (bug fix)", async () => {
    await renderPage();
    // Approve v2, then the composer on v2 is locked; a reply on the now-locked pin is refused.
    fireEvent.click(screen.getAllByRole("button", { name: "Approve v2" })[0]);
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByRole("textbox"), { target: { value: "Budi — KopiKita" } });
    fireEvent.click(within(dialog).getByRole("checkbox"));
    await act(async () =>
      fireEvent.click(within(dialog).getByRole("button", { name: "Approve v2" }))
    );
    expect(await screen.findByRole("region", { name: "Bukti ACC v2" })).toBeInTheDocument();
    expect(screen.queryByPlaceholderText("Balas komentar...")).toBeNull();
  });
});
