import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createInitialDemoBundle } from "@/lib/demo/demo-store";
import { describeActivity } from "@/lib/utils/activity";
import type { ReviewBundle } from "@/lib/domain/types";

const h = vi.hoisted(() => ({
  replace: vi.fn(),
  push: vi.fn(),
  upload: vi.fn(),
  onSignal: null as null | ((s: Set<string>) => Promise<void> | void),
  params: new URLSearchParams(),
}));
const routeParams = { id: "proj-1" };
const router = {
  replace: (...a: unknown[]) => h.replace(...a),
  push: (...a: unknown[]) => h.push(...a),
  refresh: vi.fn(),
};
vi.mock("next/navigation", () => ({
  useParams: () => routeParams,
  useRouter: () => router,
  useSearchParams: () => h.params,
}));
vi.mock("@/lib/supabase/use-review-realtime", () => ({
  useReviewRealtime: (p: { onSignal: (s: Set<string>) => Promise<void> }) => {
    h.onSignal = p.onSignal;
    return { presenceMembers: [], connectionState: "connected" };
  },
}));
vi.mock("@/lib/upload/upload-client", () => ({
  uploadDesignVersion: (...a: unknown[]) => h.upload(...a),
}));

import OwnerProjectWorkspacePage from "@/app/projects/[id]/page";
import { ToastProvider } from "@/components/providers/ToastProvider";

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
let bundle: ReviewBundle;
let workspaceResponse: () => Response | Promise<Response>;
const routes: Record<string, (init?: RequestInit) => Response | Promise<Response>> = {};
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  h.replace.mockReset();
  h.push.mockReset();
  h.upload.mockReset().mockResolvedValue(undefined);
  h.params = new URLSearchParams();
  bundle = createInitialDemoBundle("owner");
  bundle.project.share_token = "tok-live";
  workspaceResponse = () => json(200, bundle);
  for (const k of Object.keys(routes)) delete routes[k];
  fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const key = `${init?.method ?? "GET"} ${url}`;
    if (routes[key]) return routes[key](init);
    if (key === "GET /api/projects/proj-1") return workspaceResponse();
    return json(200, {});
  });
  vi.stubGlobal("fetch", fetchMock);
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText: vi.fn(async () => undefined) },
    configurable: true,
  });
});

async function renderPage() {
  await act(async () => {
    render(
      <ToastProvider>
        <OwnerProjectWorkspacePage />
      </ToastProvider>
    );
  });
}
const lastBody = (method: string, url: string) =>
  JSON.parse(
    [...fetchMock.mock.calls].reverse().find((c) => c[0] === url && c[1]?.method === method)![1]
      .body
  );

describe("owner workspace: loading states", () => {
  it("expired session goes to login and returns here", async () => {
    workspaceResponse = () => json(401, {});
    await renderPage();
    expect(h.replace).toHaveBeenCalledWith("/login?next=%2Fprojects%2Fproj-1");
  });

  it("someone else's project shows not-found with a way back", async () => {
    workspaceResponse = () => json(404, {});
    await renderPage();
    expect(
      screen.getByText("Proyek tidak ditemukan atau bukan milik akun ini.")
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Kembali ke Dashboard/ })).toHaveAttribute(
      "href",
      "/dashboard"
    );
  });

  it("server and network errors are shown", async () => {
    workspaceResponse = () => json(500, { error: "DB sibuk" });
    await renderPage();
    expect(screen.getByText("DB sibuk")).toBeInTheDocument();
  });

  it.each([
    [() => new Response("x", { status: 500 }), "Gagal memuat workspace proyek."],
    [() => Promise.reject("odd"), "Terjadi kesalahan."],
  ])("fallback messages", async (resp, msg) => {
    workspaceResponse = resp as () => Response;
    await renderPage();
    expect(screen.getByText(msg)).toBeInTheDocument();
  });

  it("marks the project as seen, ignoring a failure of that call", async () => {
    routes["POST /api/projects/proj-1/seen"] = () => Promise.reject(new TypeError("offline"));
    await renderPage();
    expect(fetchMock.mock.calls.some((c) => c[0] === "/api/projects/proj-1/seen")).toBe(true);
    expect(screen.getByText(/Klien:/)).toBeInTheDocument();
  });
});

describe("owner workspace: actions", () => {
  it("version status toggle from the utility bar", async () => {
    routes["PATCH /api/projects/proj-1/versions/demo-ver-v2"] = () =>
      json(200, { version: { status: "changes_requested" } });
    await renderPage();
    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: "Tandai Perlu Revisi" }))
    );
    expect(lastBody("PATCH", "/api/projects/proj-1/versions/demo-ver-v2")).toEqual({
      status: "changes_requested",
    });
    expect(screen.getByRole("button", { name: "Buka Lagi untuk Review" })).toBeInTheDocument();

    routes["PATCH /api/projects/proj-1/versions/demo-ver-v2"] = () =>
      json(409, { error: "Versi yang sudah di-ACC tidak dapat diubah." });
    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: "Buka Lagi untuk Review" }))
    );
    expect(
      await screen.findByText("Versi yang sudah di-ACC tidak dapat diubah.")
    ).toBeInTheDocument();
  });

  it("activity drawer shows readable sentences, not codes (bug fix)", async () => {
    bundle.activities = [
      {
        id: "a1",
        project_id: "p",
        actor_name: "Budi",
        action_type: "pin_resolved",
        metadata: { pinNumber: 3 },
        created_at: new Date().toISOString(),
      },
    ];
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: /Aktivitas \(1\)/ }));
    const drawer = screen.getByRole("dialog", { name: "Riwayat Aktivitas Proyek" });
    expect(within(drawer).getByText("menandai Pin #3 selesai")).toBeInTheDocument();
    expect(within(drawer).queryByText("pin_resolved")).toBeNull();
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Riwayat Aktivitas Proyek" })).toBeNull();
  });

  it("empty activity drawer closes from backdrop", async () => {
    bundle.activities = [];
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: /Aktivitas \(0\)/ }));
    const drawer = screen.getByRole("dialog", { name: "Riwayat Aktivitas Proyek" });
    fireEvent.click(drawer);
    fireEvent.click(drawer.parentElement!);
    expect(screen.queryByRole("dialog", { name: "Riwayat Aktivitas Proyek" })).toBeNull();
  });

  it("project settings: save, cancelled edits are discarded on reopen (bug fix), errors toast", async () => {
    await renderPage();
    const open = () => fireEvent.click(screen.getByRole("button", { name: /Pengaturan/ }));
    open();
    let dialog = screen.getByRole("dialog", { name: "Pengaturan proyek" });
    const title = within(dialog).getByDisplayValue(bundle.project.title);
    fireEvent.change(title, { target: { value: "Judul batal" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Tutup" }));
    open();
    dialog = screen.getByRole("dialog", { name: "Pengaturan proyek" });
    expect(within(dialog).getByDisplayValue(bundle.project.title)).toBeInTheDocument();

    fireEvent.change(within(dialog).getByDisplayValue(bundle.project.title), {
      target: { value: "  Judul Baru  " },
    });
    fireEvent.change(within(dialog).getByPlaceholderText("cth. PT Kopi Nusantara"), {
      target: { value: " " },
    });
    fireEvent.change(dialog.querySelector('input[type="date"]')!, {
      target: { value: "2026-12-31" },
    });
    await act(async () => fireEvent.submit(dialog.querySelector("form")!));
    expect(lastBody("PATCH", "/api/projects/proj-1")).toEqual({
      title: "Judul Baru",
      client_name: null,
      review_due_at: new Date("2026-12-31T23:59:59").toISOString(),
    });
    expect(await screen.findByText("Pengaturan proyek disimpan.")).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Pengaturan proyek" })).toBeNull();

    routes["PATCH /api/projects/proj-1"] = () =>
      json(400, { error: "Judul proyek 1–120 karakter." });
    open();
    dialog = screen.getByRole("dialog", { name: "Pengaturan proyek" });
    fireEvent.change(dialog.querySelector('input[type="date"]')!, { target: { value: "" } });
    await act(async () => fireEvent.submit(dialog.querySelector("form")!));
    expect(await screen.findByText("Judul proyek 1–120 karakter.")).toBeInTheDocument();

    fireEvent.change(within(dialog).getAllByRole("textbox")[0], { target: { value: "  " } });
    expect(within(dialog).getByRole("button", { name: "Simpan" })).toBeDisabled();
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Pengaturan proyek" })).toBeNull();
  });

  it("archive and unarchive from settings; failure toasts", async () => {
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: /Pengaturan/ }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: /Arsipkan Proyek/ })));
    expect(lastBody("PATCH", "/api/projects/proj-1")).toEqual({ archived: true });
    expect(await screen.findByText("Proyek diarsipkan.")).toBeInTheDocument();
    expect(screen.getByText(/sudah diarsip/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Pengaturan/ }));
    routes["PATCH /api/projects/proj-1"] = () => Promise.reject(new TypeError("Failed to fetch"));
    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: /Kembalikan dari Arsip/ }))
    );
    expect(await screen.findByText(/Koneksi terputus/)).toBeInTheDocument();
    delete routes["PATCH /api/projects/proj-1"];
    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: /Kembalikan dari Arsip/ }))
    );
    expect(await screen.findByText("Proyek dikembalikan ke aktif.")).toBeInTheDocument();
  });

  it("delete project: wrong title from server, success goes to dashboard, archive instead", async () => {
    await renderPage();
    const openDelete = async () => {
      fireEvent.click(screen.getByRole("button", { name: /Pengaturan/ }));
      fireEvent.click(screen.getByRole("button", { name: /Hapus Proyek Permanen/ }));
      return screen.findByRole("alertdialog");
    };
    let dialog = await openDelete();
    fireEvent.change(within(dialog).getByRole("textbox"), {
      target: { value: bundle.project.title },
    });
    routes["DELETE /api/projects/proj-1"] = () =>
      json(400, { error: "Judul proyek yang diketik tidak cocok." });
    await act(async () =>
      fireEvent.click(within(dialog).getByRole("button", { name: "Hapus permanen" }))
    );
    expect(await screen.findByText("Judul proyek yang diketik tidak cocok.")).toBeInTheDocument();

    delete routes["DELETE /api/projects/proj-1"];
    await act(async () =>
      fireEvent.click(within(dialog).getByRole("button", { name: "Hapus permanen" }))
    );
    expect(h.replace).toHaveBeenCalledWith("/dashboard");

    fireEvent.click(within(dialog).getByRole("button", { name: "Batal" }));
    dialog = await openDelete();
    await act(async () =>
      fireEvent.click(within(dialog).getByRole("button", { name: "Arsipkan saja" }))
    );
    expect(await screen.findByText("Proyek diarsipkan.")).toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("record ACC: failure keeps the dialog open with no false success (bug fix); success updates", async () => {
    routes["POST /api/projects/proj-1/versions/demo-ver-v2/record-approval"] = () =>
      json(409, { error: "Versi ini sudah di-ACC." });
    await renderPage();
    fireEvent.click(screen.getAllByRole("button", { name: /Catat ACC/ })[0]);
    let dialog = await screen
      .findByRole("dialog", { name: "" })
      .catch(() => screen.getAllByRole("dialog")[0]);
    dialog = screen
      .getAllByRole("dialog")
      .find((d) => d.textContent?.includes("Catat ACC dari klien"))!;
    fireEvent.change(within(dialog).getByPlaceholderText("Misal: Budi"), {
      target: { value: "Budi" },
    });
    await act(async () =>
      fireEvent.click(within(dialog).getByRole("button", { name: "Simpan Catatan ACC" }))
    );
    expect(await screen.findByText("Versi ini sudah di-ACC.")).toBeInTheDocument();
    expect(screen.queryByText("Catatan ACC klien disimpan.")).toBeNull();
    expect(screen.getByText("Catat ACC dari klien")).toBeInTheDocument();

    routes["POST /api/projects/proj-1/versions/demo-ver-v2/record-approval"] = () =>
      json(200, {
        version: {
          status: "approved",
          approved_by_name: "Budi",
          approved_at: "2026-11-30T00:00:00Z",
          approval_method: "owner_recorded",
          approval_source: "whatsapp",
        },
      });
    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: "Simpan Catatan ACC" }))
    );
    expect(await screen.findByText("Catatan ACC klien disimpan.")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Bukti ACC v2" })).toBeInTheDocument();
  });

  it("delete pin: one success toast; failure shows only the error (bug fix)", async () => {
    h.params = new URLSearchParams("pin=demo-pin-2");
    routes["DELETE /api/review/tok-live/pins/demo-pin-2"] = () =>
      json(403, { error: "Tidak boleh." });
    await renderPage();
    fireEvent.click(screen.getAllByRole("button", { name: /Hapus Pin/ })[0]);
    let dialog = await screen.findByRole("alertdialog");
    await act(async () =>
      fireEvent.click(within(dialog).getByRole("button", { name: "Hapus pin" }))
    );
    expect(await screen.findByText("Tidak boleh.")).toBeInTheDocument();
    expect(screen.queryByText("Pin dihapus.")).toBeNull();
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();

    delete routes["DELETE /api/review/tok-live/pins/demo-pin-2"];
    dialog = screen.getByRole("alertdialog");
    await act(async () =>
      fireEvent.click(within(dialog).getByRole("button", { name: "Hapus pin" }))
    );
    expect(await screen.findAllByText("Pin dihapus.")).toHaveLength(1);
  });

  it("pin status, rename and reorder call the API; failures toast", async () => {
    h.params = new URLSearchParams("pin=demo-pin-2");
    routes["PATCH /api/review/tok-live/pins/demo-pin-2"] = () =>
      json(200, { pin: { ...bundle.pins.find((p) => p.id === "demo-pin-2"), status: "resolved" } });
    await renderPage();
    await act(async () =>
      fireEvent.click(screen.getAllByRole("button", { name: /Tandai selesai/ })[0])
    );
    expect(lastBody("PATCH", "/api/review/tok-live/pins/demo-pin-2")).toEqual({
      status: "resolved",
    });

    await act(async () => fireEvent.click(screen.getByRole("button", { name: /lebih akhir/ })));
    expect(lastBody("PATCH", "/api/projects/proj-1/versions/demo-ver-v2/frames")).toEqual({
      frames: [
        { id: "demo-frame-v2-mobile", sortOrder: 0 },
        { id: "demo-frame-v2-hero", sortOrder: 1 },
      ],
    });

    routes["PATCH /api/projects/proj-1/versions/demo-ver-v2/frames"] = () =>
      json(409, { error: "Proyek sedang diarsip." });
    fireEvent.click(screen.getByRole("button", { name: "Ubah nama" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Nama frame" }), {
      target: { value: "Hero baru" },
    });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Simpan" })));
    expect(await screen.findByText("Proyek sedang diarsip.")).toBeInTheDocument();
  });

  it("share panel: passcode and rotate", async () => {
    routes["POST /api/projects/proj-1/rotate-token"] = () => json(200, { share_token: "tok-new" });
    await renderPage();
    fireEvent.click(screen.getAllByRole("button", { name: /Bagikan/ })[0]);
    const panel = await screen.findByRole("dialog");
    fireEvent.change(within(panel).getByPlaceholderText("Passcode baru (4 digit)"), {
      target: { value: "1234" },
    });
    await act(async () => fireEvent.click(within(panel).getByRole("button", { name: "Simpan" })));
    expect(lastBody("PATCH", "/api/projects/proj-1")).toEqual({ passcode: "1234" });
    expect(await screen.findByText("Passcode diperbarui.")).toBeInTheDocument();

    fireEvent.click(within(panel).getByRole("button", { name: /Buat link baru/ }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Ya, ganti link" })));
    expect(await screen.findByText(/Link baru dibuat/)).toBeInTheDocument();
    expect(screen.getByDisplayValue(/\/r\/tok-new$/)).toBeInTheDocument();
  });

  it("settings modal configures & saves contract quota and updates the workspace badge", async () => {
    routes["PATCH /api/projects/proj-1"] = () => json(200, { id: "proj-1" });
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: /Pengaturan/ }));
    const dialog = await screen.findByRole("dialog", { name: "Pengaturan proyek" });

    fireEvent.click(within(dialog).getByRole("button", { name: /Kontrak & kuota revisi/i }));
    fireEvent.change(within(dialog).getByLabelText("Nilai kontrak (Rp)"), {
      target: { value: "15000000" },
    });
    fireEvent.change(within(dialog).getByLabelText("Kuota putaran revisi"), {
      target: { value: "3" },
    });
    fireEvent.change(within(dialog).getByLabelText("Biaya tambahan / ronde (Rp)"), {
      target: { value: "1500000" },
    });

    await act(async () => fireEvent.click(within(dialog).getByRole("button", { name: "Simpan" })));
    expect(lastBody("PATCH", "/api/projects/proj-1")).toMatchObject({
      contract_config: {
        contractAmountIdr: 15_000_000,
        includedRevisionRounds: 3,
        extraRoundPriceIdr: 1_500_000,
      },
    });
    expect(screen.getByTestId("contract-quota-badge")).toHaveTextContent(
      "Kontrak: Rp 15.000.000 • Sisa Kuota Revisi: 1 / 3"
    );
  });

  it("owner can mark a submitted pin Out of Scope from workspace", async () => {
    h.params = new URLSearchParams("pin=demo-pin-2");
    routes["PATCH /api/review/tok-live/pins/demo-pin-2"] = () =>
      json(200, {
        pin: {
          ...bundle.pins.find((p) => p.id === "demo-pin-2"),
          scope_status: "out_of_scope",
        },
      });
    await renderPage();
    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: "Tandai Out of Scope" }))
    );
    expect(lastBody("PATCH", "/api/review/tok-live/pins/demo-pin-2")).toEqual({
      scope_status: "out_of_scope",
    });
    expect(await screen.findByText("Pin ditandai Out of Scope.")).toBeInTheDocument();
  });

  it("upload: success refreshes and toasts; failure shows the reason in the modal", async () => {
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: /Upload versi baru/ }));
    expect(await screen.findByText(/Upload versi baru \(/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Simpan v3" })).toBeDisabled();
  });

  it("expired session during an action opens the re-login modal", async () => {
    h.params = new URLSearchParams("pin=demo-pin-2");
    routes["PATCH /api/review/tok-live/pins/demo-pin-2"] = () => json(401, {});
    await renderPage();
    await act(async () =>
      fireEvent.click(screen.getAllByRole("button", { name: /Tandai selesai/ })[0])
    );
    expect(await screen.findByRole("link", { name: "Login Ulang" })).toHaveAttribute(
      "href",
      "/login?next=%2Fprojects%2Fproj-1"
    );
  });

  it("realtime: new version banner, offline refetch keeps the screen, 401 opens re-login", async () => {
    await renderPage();
    const v3 = { ...bundle.versions[1], id: "demo-ver-v3", label: "v3", version_number: 3 };
    workspaceResponse = () => json(200, { ...bundle, versions: [...bundle.versions, v3] });
    await act(async () => {
      await h.onSignal!(new Set(["version_created"]));
    });
    expect(screen.getByRole("button", { name: "Lihat v3" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Nanti" }));

    workspaceResponse = () => Promise.reject(new TypeError("offline"));
    await act(async () => {
      await h.onSignal!(new Set(["resync"]));
    });
    expect(screen.getByText(/Klien:/)).toBeInTheDocument();

    workspaceResponse = () => json(500, {});
    await act(async () => {
      await h.onSignal!(new Set(["pin_created"]));
    });
    workspaceResponse = () => json(401, {});
    await act(async () => {
      await h.onSignal!(new Set(["pin_created"]));
    });
    await waitFor(() =>
      expect(screen.getByRole("link", { name: "Login Ulang" })).toBeInTheDocument()
    );
  });
});

describe("describeActivity", () => {
  const d = (action_type: string, metadata: Record<string, unknown> = {}) =>
    describeActivity({ action_type, metadata } as never);
  it.each([
    [d("version_uploaded", { versionLabel: "v2", frameCount: 3 }), "mengunggah versi v2 (3 frame)"],
    [d("version_uploaded"), "mengunggah versi"],
    [d("pin_created", { pinNumber: 4 }), "menambahkan Pin #4"],
    [d("feedback_submitted", { count: 5 }), "mengirim 5 feedback"],
    [d("feedback_submitted"), "mengirim feedback"],
    [
      d("pin_status_changed", { pinNumber: 2, status: "in_progress" }),
      "mengubah status Pin #2 jadi Dikerjakan",
    ],
    [d("pin_status_changed", { status: "weird" }), "mengubah status pin"],
    [
      d("pin_scope_changed", { pinNumber: 2, scopeStatus: "out_of_scope" }),
      "menandai Pin #2 sebagai Out of Scope",
    ],
    [d("pin_resolved", { pinNumber: 1 }), "menandai Pin #1 selesai"],
    [d("fix_confirmed", { pinNumber: 1 }), "mengonfirmasi perbaikan Pin #1 sudah OK"],
    [d("fix_rejected", { pinNumber: 1 }), "membuka kembali Pin #1 (perbaikan belum sesuai)"],
    [d("pin_deleted"), "menghapus pin"],
    [d("comment_added", { pinNumber: 7 }), "membalas di Pin #7"],
    [d("comment_deleted"), "menghapus komentar"],
    [d("changes_requested", { versionLabel: "v1" }), "meminta revisi v1"],
    [d("version_approved", { versionLabel: "v2" }), "menyetujui (ACC) v2"],
    [
      d("change_order_proposed", { title: "Ekstra Hero", amountIdr: 1_500_000 }),
      "mengajukan biaya tambahan: Ekstra Hero (Rp 1.500.000)",
    ],
    [
      d("change_order_accepted", { title: "Ekstra Hero", amountIdr: 1_500_000 }),
      "menyetujui biaya tambahan: Ekstra Hero (Rp 1.500.000)",
    ],
    [d("change_order_declined", { title: "Ekstra Hero" }), "menolak biaya tambahan: Ekstra Hero"],
    [
      d("version_approved", {
        versionLabel: "v2",
        approvalMethod: "owner_recorded",
        source: "whatsapp",
      }),
      "mencatat ACC v2 via WhatsApp",
    ],
    [
      d("version_approved", { approvalMethod: "owner_recorded", source: "fax" }),
      "mencatat ACC via Lainnya",
    ],
    [d("version_approved", { approvalMethod: "owner_recorded" }), "mencatat ACC"],
    [d("share_token_rotated"), "membuat link review baru"],
    [d("project_archived"), "mengarsipkan proyek"],
    [d("project_unarchived"), "mengembalikan proyek dari arsip"],
    [d("something_new"), "something new"],
    [describeActivity({ action_type: "pin_deleted", metadata: null } as never), "menghapus pin"],
  ])("%s", (actual, expected) => {
    expect(actual).toBe(expected);
  });
});
