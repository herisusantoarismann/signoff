import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";

const h = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }));
const router = {
  push: (...a: unknown[]) => h.push(...a),
  replace: (...a: unknown[]) => h.replace(...a),
  refresh: () => h.refresh(),
};
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/supabase/client", () => ({ createBrowserSupabaseClient: () => null }));

import DashboardPage from "@/app/dashboard/page";
import { ToastProvider } from "@/components/providers/ToastProvider";

const now = Date.now();
const iso = (offsetDays: number) => new Date(now + offsetDays * 86_400_000).toISOString();
const project = (over: Record<string, unknown>) => ({
  id: "p",
  title: "Proyek",
  client_name: null,
  review_due_at: null,
  archived_at: null,
  open_pin_count: 0,
  new_feedback_count: 0,
  last_activity_at: iso(-1),
  latest_version: { label: "v1", status: "in_review" },
  ...over,
});
const PROJECTS = [
  project({
    id: "a",
    title: "KopiKita Redesign",
    client_name: "Budi",
    new_feedback_count: 120,
    open_pin_count: 3,
    review_due_at: iso(-2),
  }),
  project({
    id: "b",
    title: "Toko Sepatu",
    latest_version: { label: "v2", status: "changes_requested" },
  }),
  project({ id: "c", title: "Klinik Gigi", latest_version: { label: "v3", status: "approved" } }),
  project({ id: "d", title: "Draft Baru", latest_version: null }),
  project({ id: "e", title: "Lama Sekali", archived_at: iso(-10) }),
];

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
let fetchMock: ReturnType<typeof vi.fn>;
let projectsResponse: () => Response | Promise<Response>;

beforeEach(() => {
  for (const fn of [h.push, h.replace, h.refresh]) fn.mockReset();
  projectsResponse = () => json(200, { projects: PROJECTS });
  fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === "/api/projects") return projectsResponse();
    if (url === "/api/account") return json(200, { email: "raka@studio.test", studio_name: null });
    if (init?.method === "PATCH") return json(200, {});
    if (init?.method === "DELETE") return json(200, { deleted: true });
    return json(404, {});
  });
  vi.stubGlobal("fetch", fetchMock);
});

async function renderPage() {
  await act(async () => {
    render(
      <ToastProvider>
        <DashboardPage />
      </ToastProvider>
    );
  });
}
const titles = () =>
  screen
    .queryAllByRole("link")
    .filter((a) => a.getAttribute("href")?.startsWith("/projects/"))
    .map((a) => a.textContent);
const pill = (label: string) =>
  screen.getAllByRole("button").find((b) => b.textContent?.startsWith(label))!;

describe("dashboard", () => {
  it("lists active projects with badges, counts and the account label", async () => {
    await renderPage();
    expect(titles()).toEqual(["KopiKita Redesign", "Toko Sepatu", "Klinik Gigi", "Draft Baru"]);
    expect(screen.getByText("99+ baru")).toBeInTheDocument();
    expect(screen.getByText("3 pin open")).toBeInTheDocument();
    expect(screen.getByText("Lewat tenggat")).toBeInTheDocument();
    expect(screen.getByText("Belum ada versi")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "raka@studio.test" })).toBeInTheDocument();
    expect(pill("Semua")).toHaveTextContent("Semua4");
    expect(pill("Feedback baru")).toHaveTextContent("1");
  });

  it("filters by status pills and resets", async () => {
    await renderPage();
    fireEvent.click(pill("Perlu revisi"));
    expect(titles()).toEqual(["Toko Sepatu"]);
    fireEvent.click(pill("Sudah ACC"));
    expect(titles()).toEqual(["Klinik Gigi"]);
    fireEvent.click(pill("Sedang review"));
    expect(titles()).toEqual(["KopiKita Redesign"]);
    fireEvent.click(pill("Feedback baru"));
    expect(titles()).toEqual(["KopiKita Redesign"]);
  });

  it("search matches title or client, ignores case and surrounding spaces (bug fix)", async () => {
    await renderPage();
    const box = screen.getByPlaceholderText("Cari judul atau nama klien...");
    fireEvent.change(box, { target: { value: "budi " } });
    expect(titles()).toEqual(["KopiKita Redesign"]);
    fireEvent.change(box, { target: { value: "  SEPATU" } });
    expect(titles()).toEqual(["Toko Sepatu"]);
    fireEvent.change(box, { target: { value: "zzz" } });
    expect(screen.getByText('Tidak ada proyek untuk "zzz".')).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reset filter" }));
    expect(titles()).toHaveLength(4);
  });

  it("empty filter result without search offers a reset", async () => {
    projectsResponse = () => json(200, { projects: [PROJECTS[0]] });
    await renderPage();
    fireEvent.click(pill("Sudah ACC"));
    expect(screen.getByText("Tidak ada proyek di filter status ini.")).toBeInTheDocument();
  });

  it("archive tab shows archived projects read-only", async () => {
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Arsip" }));
    expect(titles()).toEqual(["Lama Sekali"]);
    expect(screen.getByText("Diarsip (Read-only)")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Aktif" }));
    expect(titles()).toHaveLength(4);
  });

  it("empty archive and first-run states", async () => {
    projectsResponse = () => json(200, { projects: [] });
    await renderPage();
    expect(screen.getByRole("button", { name: "Buat proyek pertama" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Lihat demo" })).toHaveAttribute("href", "/demo");
    fireEvent.click(screen.getByRole("button", { name: "Buat proyek pertama" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Batal" }));
    fireEvent.click(screen.getByRole("button", { name: "Arsip" }));
    expect(screen.queryByRole("button", { name: "Buat proyek pertama" })).toBeNull();
  });

  it("opens a project by clicking the card or with the keyboard-reachable title link (a11y fix)", async () => {
    await renderPage();
    const link = screen.getByRole("link", { name: "Toko Sepatu" });
    expect(link).toHaveAttribute("href", "/projects/b");
    fireEvent.click(link);
    expect(h.push).not.toHaveBeenCalled(); // the link navigates by itself
    fireEvent.click(screen.getByText("v2").closest("div[class*='cursor-pointer']")!);
    expect(h.push).toHaveBeenCalledWith("/projects/b");
  });

  it("archives with undo, and restores", async () => {
    await renderPage();
    fireEvent.click(screen.getAllByRole("button", { name: "Arsipkan proyek" })[1]);
    const toast = await screen.findByText('"Toko Sepatu" diarsipkan.');
    expect(JSON.parse(fetchMock.mock.calls.find((c) => c[1]?.method === "PATCH")![1].body)).toEqual(
      { archived: true }
    );
    await act(async () =>
      fireEvent.click(within(toast.parentElement!).getByRole("button", { name: "Batalkan" }))
    );
    expect(await screen.findByText('"Toko Sepatu" dikembalikan ke Aktif.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Arsip" }));
    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: "Kembalikan proyek" }))
    );
    expect(await screen.findByText('"Lama Sekali" dikembalikan ke Aktif.')).toBeInTheDocument();
  });

  it("archive failures (server or offline) show one error toast", async () => {
    await renderPage();
    fetchMock.mockImplementationOnce(async () => json(500, {}));
    await act(async () =>
      fireEvent.click(screen.getAllByRole("button", { name: "Arsipkan proyek" })[0])
    );
    expect(await screen.findByText("Gagal mengubah status arsip.")).toBeInTheDocument();
  });

  it("archive offline does not crash (bug fix)", async () => {
    await renderPage();
    fetchMock.mockImplementationOnce(async () => {
      throw new TypeError("Failed to fetch");
    });
    await act(async () =>
      fireEvent.click(screen.getAllByRole("button", { name: "Arsipkan proyek" })[0])
    );
    expect(await screen.findByText("Gagal mengubah status arsip.")).toBeInTheDocument();
  });

  it("permanent delete: typed title, success toast; server error; offline; archive instead", async () => {
    await renderPage();
    const openDelete = () =>
      fireEvent.click(screen.getAllByRole("button", { name: "Hapus permanen" })[0]);
    const typeAndDelete = async () => {
      const dialog = screen.getByRole("alertdialog");
      fireEvent.change(within(dialog).getByPlaceholderText("KopiKita Redesign"), {
        target: { value: "KopiKita Redesign" },
      });
      await act(async () =>
        fireEvent.click(within(dialog).getByRole("button", { name: "Hapus permanen" }))
      );
    };

    openDelete();
    fetchMock.mockImplementationOnce(async () =>
      json(400, { error: "Judul proyek yang diketik tidak cocok." })
    );
    await typeAndDelete();
    expect(await screen.findByText("Judul proyek yang diketik tidak cocok.")).toBeInTheDocument();

    fetchMock.mockImplementationOnce(async () => new Response("bad gateway", { status: 502 }));
    await typeAndDelete();
    expect(await screen.findByText("Gagal menghapus proyek.")).toBeInTheDocument();

    fetchMock.mockImplementationOnce(async () => {
      throw new TypeError("offline");
    });
    await typeAndDelete();
    expect(await screen.findByText("Koneksi gagal. Coba lagi.")).toBeInTheDocument();

    await typeAndDelete();
    expect(await screen.findByText("Proyek dihapus permanen.")).toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).toBeNull();

    openDelete();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Arsipkan saja" })));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(await screen.findByText('"KopiKita Redesign" diarsipkan.')).toBeInTheDocument();

    openDelete();
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Batal" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("creating a project opens it", async () => {
    await renderPage();
    fetchMock.mockImplementationOnce(async () => json(201, { project: { id: "new-1" } }));
    fireEvent.click(
      screen
        .getAllByRole("button")
        .find((b) => /Proyek baru|Buat proyek/.test(b.textContent ?? ""))!
    );
    fireEvent.change(screen.getByPlaceholderText(/Redesign Landing Page/), {
      target: { value: "Baru" },
    });
    await act(async () => fireEvent.submit(screen.getByRole("dialog")));
    expect(h.push).toHaveBeenCalledWith("/projects/new-1");
  });

  it("expired session redirects to login", async () => {
    projectsResponse = () => json(401, {});
    await renderPage();
    expect(h.replace).toHaveBeenCalledWith("/login?next=/dashboard");
  });

  it("load error shows the message and retries", async () => {
    projectsResponse = () => json(500, { error: "Database sedang sibuk." });
    await renderPage();
    expect(screen.getByRole("alert")).toHaveTextContent("Database sedang sibuk.");
    projectsResponse = () => new Response("x", { status: 500 });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Coba lagi" })));
    expect(screen.getByRole("alert")).toHaveTextContent("Gagal memuat proyek.");
    projectsResponse = () => Promise.reject("weird");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Coba lagi" })));
    expect(screen.getByRole("alert")).toHaveTextContent("Gagal memuat data.");
    projectsResponse = () => json(200, { projects: PROJECTS });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Coba lagi" })));
    expect(titles()).toHaveLength(4);
  });

  it("refreshes silently on focus, visibility and every minute; a failed silent refresh keeps the list", async () => {
    vi.useFakeTimers();
    try {
      await renderPage();
      const projectCalls = () =>
        fetchMock.mock.calls.filter((c) => c[0] === "/api/projects").length;
      const start = projectCalls();
      await act(async () => {
        window.dispatchEvent(new Event("focus"));
      });
      await act(async () => {
        document.dispatchEvent(new Event("visibilitychange"));
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(60_000);
      });
      expect(projectCalls()).toBe(start + 3);

      projectsResponse = () => json(500, {});
      await act(async () => {
        window.dispatchEvent(new Event("focus"));
      });
      expect(screen.queryByRole("alert")).toBeNull();
      expect(titles()).toHaveLength(4);

      Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
      await act(async () => {
        window.dispatchEvent(new Event("focus"));
      });
      expect(projectCalls()).toBe(start + 4);
    } finally {
      Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
      vi.useRealTimers();
    }
  });

  it("account label falls back when the account call fails", async () => {
    fetchMock.mockImplementation(async (url: string) =>
      url === "/api/projects" ? json(200, { projects: [] }) : json(500, {})
    );
    await renderPage();
    expect(screen.getByRole("button", { name: "Akun" })).toBeInTheDocument();
  });
});
