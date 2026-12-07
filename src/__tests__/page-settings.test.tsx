import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";

const h = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
  client: true,
  auth: { updateUser: vi.fn(), signOut: vi.fn() },
}));

const router = {
  push: (...a: unknown[]) => h.push(...a),
  replace: (...a: unknown[]) => h.replace(...a),
  refresh: () => h.refresh(),
};
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/supabase/client", () => ({
  createBrowserSupabaseClient: () => (h.client ? { auth: h.auth } : null),
}));

import SettingsPage from "@/app/settings/page";
import { ToastProvider } from "@/components/providers/ToastProvider";

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  h.client = true;
  for (const fn of [h.push, h.replace, h.refresh]) fn.mockReset();
  h.auth.updateUser.mockReset().mockResolvedValue({ error: null });
  h.auth.signOut.mockReset().mockResolvedValue({ error: null });
  fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
    if (!init || init.method === undefined)
      return json(200, { id: "u", email: "Raka@Studio.test", studio_name: "Raka Studio" });
    if (init.method === "PATCH") return json(200, { profile: { studio_name: "x" } });
    if (init.method === "DELETE") return json(200, { deleted: true });
    return json(404, {});
  });
  vi.stubGlobal("fetch", fetchMock);
});

async function renderPage() {
  await act(async () => {
    render(
      <ToastProvider>
        <SettingsPage />
      </ToastProvider>
    );
  });
}
const submitOf = (name: string) =>
  act(async () => fireEvent.submit(screen.getByRole("button", { name }).closest("form")!));

describe("settings page", () => {
  it("loads profile into the form and the header", async () => {
    await renderPage();
    expect(screen.getByPlaceholderText("Misal: Raka Studio")).toHaveValue("Raka Studio");
    expect(screen.getByRole("button", { name: "Raka Studio" })).toBeInTheDocument();
    expect(screen.getByText(/"Raka Studio mengundang kamu mereview"/)).toBeInTheDocument();
  });

  it("expired session goes to login and comes back here", async () => {
    fetchMock.mockResolvedValueOnce(json(401, {}));
    await renderPage();
    expect(h.replace).toHaveBeenCalledWith("/login?next=/settings");
  });

  it("failed load: friendly toast and delete stays disabled even with an empty input (bug fix)", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await renderPage();
    expect(await screen.findByText("Koneksi gagal. Coba lagi.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Hapus akun permanen/ }));
    expect(screen.getByRole("button", { name: "Hapus akun" })).toBeDisabled();
  });

  it("server error on load keeps empty fields", async () => {
    fetchMock.mockResolvedValueOnce(json(500, {}));
    await renderPage();
    expect(screen.getByPlaceholderText("Misal: Raka Studio")).toHaveValue("");
    expect(screen.getByText(/"Kamu diundang untuk mereview proyek ini"/)).toBeInTheDocument();
  });

  it("saves the trimmed studio name; shows server and network errors", async () => {
    await renderPage();
    fireEvent.change(screen.getByPlaceholderText("Misal: Raka Studio"), {
      target: { value: "  Studio Baru  " },
    });
    await submitOf("Simpan profil");
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ studio_name: "Studio Baru" });
    expect(await screen.findByText("Nama studio diperbarui.")).toBeInTheDocument();

    fetchMock.mockResolvedValueOnce(json(400, { error: "Nama studio maksimal 60 karakter." }));
    await submitOf("Simpan profil");
    expect(await screen.findByText("Nama studio maksimal 60 karakter.")).toBeInTheDocument();

    fetchMock.mockResolvedValueOnce(new Response("<html>", { status: 502 }));
    await submitOf("Simpan profil");
    expect(await screen.findByText("Gagal menyimpan profil.")).toBeInTheDocument();

    fetchMock.mockRejectedValueOnce(new TypeError("offline"));
    await submitOf("Simpan profil");
    expect(await screen.findByText("Koneksi gagal. Coba lagi.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Simpan profil" })).toBeEnabled();
  });

  it("changes email (waits for confirmation) and reports errors", async () => {
    await renderPage();
    const field = screen.getByPlaceholderText("Email baru");
    expect(screen.getByRole("button", { name: "Ganti email" })).toBeDisabled();
    fireEvent.change(field, { target: { value: " baru@studio.test " } });
    await submitOf("Ganti email");
    expect(h.auth.updateUser).toHaveBeenCalledWith({
      email: "baru@studio.test",
      data: { locale: "id" },
    });
    expect(await screen.findByText("Menunggu konfirmasi di baru@studio.test")).toBeInTheDocument();

    h.auth.updateUser.mockResolvedValueOnce({ error: { message: "Email sudah dipakai" } });
    await submitOf("Ganti email");
    expect(await screen.findByText("Email sudah dipakai")).toBeInTheDocument();
  });

  it("changes password with a minimum length", async () => {
    await renderPage();
    const field = screen.getByPlaceholderText(/Password baru/);
    fireEvent.change(field, { target: { value: "123" } });
    await submitOf("Simpan password");
    expect(await screen.findByText("Password baru minimal 6 karakter.")).toBeInTheDocument();
    expect(h.auth.updateUser).not.toHaveBeenCalled();

    fireEvent.change(field, { target: { value: "rahasia-baru" } });
    await submitOf("Simpan password");
    expect(h.auth.updateUser).toHaveBeenCalledWith({ password: "rahasia-baru" });
    expect(field).toHaveValue("");

    h.auth.updateUser.mockResolvedValueOnce({ error: { message: "Password terlalu lemah" } });
    fireEvent.change(field, { target: { value: "rahasia-baru" } });
    await submitOf("Simpan password");
    expect(await screen.findByText("Password terlalu lemah")).toBeInTheDocument();
  });

  it("signs out on every device", async () => {
    await renderPage();
    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: "Keluar dari semua perangkat" }))
    );
    expect(h.auth.signOut).toHaveBeenCalledWith({ scope: "global" });
    expect(h.push).toHaveBeenCalledWith("/login");
  });

  it("without Supabase the auth actions do nothing harmful", async () => {
    h.client = false;
    await renderPage();
    fireEvent.change(screen.getByPlaceholderText("Email baru"), { target: { value: "a@b.id" } });
    await submitOf("Ganti email");
    fireEvent.change(screen.getByPlaceholderText(/Password baru/), {
      target: { value: "rahasia" },
    });
    await submitOf("Simpan password");
    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: "Keluar dari semua perangkat" }))
    );
    expect(h.push).not.toHaveBeenCalled();
  });

  it("delete account: dialog with focus trap, exact email (case-insensitive), Esc and Batal", async () => {
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: /Hapus akun permanen/ }));
    const dialog = screen.getByRole("alertdialog", { name: /Konfirmasi hapus akun/ });
    const confirm = within(dialog).getByRole("button", { name: "Hapus akun" });
    const input = within(dialog).getByPlaceholderText("Raka@Studio.test");
    expect(confirm).toBeDisabled();
    fireEvent.change(input, { target: { value: "raka@studio.tes" } });
    expect(confirm).toBeDisabled();
    fireEvent.change(input, { target: { value: "  RAKA@studio.test " } });
    expect(confirm).toBeEnabled();

    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(screen.queryByRole("alertdialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Hapus akun permanen/ }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Batal" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Hapus akun permanen/ }));
    fireEvent.click(screen.getByRole("alertdialog"));
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("alertdialog").parentElement!);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("delete account: success signs out locally and goes home; failures toast", async () => {
    await renderPage();
    const open = () => fireEvent.click(screen.getByRole("button", { name: /Hapus akun permanen/ }));
    const confirm = async () => {
      fireEvent.change(
        within(screen.getByRole("alertdialog")).getByPlaceholderText("Raka@Studio.test"),
        { target: { value: "raka@studio.test" } }
      );
      await act(async () => fireEvent.click(screen.getByRole("button", { name: "Hapus akun" })));
    };
    open();
    fetchMock.mockResolvedValueOnce(json(400, { error: "Email konfirmasi tidak cocok." }));
    await confirm();
    expect(await screen.findByText("Email konfirmasi tidak cocok.")).toBeInTheDocument();

    fetchMock.mockResolvedValueOnce(new Response("x", { status: 500 }));
    await confirm();
    expect(await screen.findByText("Gagal menghapus akun.")).toBeInTheDocument();

    fetchMock.mockRejectedValueOnce(new TypeError("offline"));
    await confirm();
    expect(await screen.findByText("Koneksi gagal. Coba lagi.")).toBeInTheDocument();

    await confirm();
    expect(JSON.parse(fetchMock.mock.calls.at(-1)![1].body)).toEqual({
      confirmEmail: "raka@studio.test",
    });
    expect(h.auth.signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(h.push).toHaveBeenCalledWith("/");

    h.client = false;
    await confirm();
    expect(h.push).toHaveBeenCalledTimes(2);
  });
});
