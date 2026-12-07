import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createInitialDemoBundle } from "@/lib/demo/demo-store";
import type { ReviewBundle } from "@/lib/domain/types";

const h = vi.hoisted(() => ({
  params: new URLSearchParams(),
  onSignal: null as null | ((s: Set<string>) => Promise<void> | void),
}));
const stableParams = { token: "tok-live" };
vi.mock("next/navigation", () => ({
  useParams: () => stableParams,
  useSearchParams: () => h.params,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/lib/supabase/use-review-realtime", () => ({
  useReviewRealtime: (p: { onSignal: (s: Set<string>) => Promise<void> }) => {
    h.onSignal = p.onSignal;
    return { presenceMembers: [], connectionState: "connected" };
  },
}));

import ClientReviewPage from "@/app/r/[token]/page";
import { ToastProvider } from "@/components/providers/ToastProvider";

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const gate = (over: Record<string, unknown> = {}) => ({
  joined: false,
  project: {
    id: "proj-1",
    title: "KopiKita Redesign",
    has_passcode: false,
    review_due_at: null,
    archived_at: null,
    studio_name: "Studio Senja",
    ...over,
  },
});
let joinedBundle: ReviewBundle;
let reviewResponse: () => Response | Promise<Response>;
let fetchMock: ReturnType<typeof vi.fn>;
const routes: Record<string, (init?: RequestInit) => Response | Promise<Response>> = {};

beforeEach(() => {
  localStorage.clear();
  h.params = new URLSearchParams();
  joinedBundle = createInitialDemoBundle("client");
  reviewResponse = () => json(200, { joined: true, ...joinedBundle });
  for (const k of Object.keys(routes)) delete routes[k];
  fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    const route = routes[`${method} ${url}`];
    if (route) return route(init);
    if (url === "/api/review/tok-live" && method === "GET") return reviewResponse();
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
        <ClientReviewPage />
      </ToastProvider>
    );
  });
}
const sentBody = (method: string, url: string) =>
  JSON.parse(fetchMock.mock.calls.find((c) => c[0] === url && c[1]?.method === method)![1].body);

describe("review room: link states", () => {
  it("inactive or rotated link explains what to do", async () => {
    reviewResponse = () => json(404, { error: "Link ini sudah tidak aktif." });
    await renderPage();
    expect(screen.getByText(/Minta link terbaru dari desainer/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Lihat Demo Interaktif" })).toHaveAttribute(
      "href",
      "/demo"
    );
  });

  it("server or network failure offers a retry", async () => {
    reviewResponse = () => json(500, { error: "Server sibuk." });
    await renderPage();
    expect(screen.getByText(/Server sibuk\./)).toBeInTheDocument();
    reviewResponse = () => Promise.reject(new TypeError("Failed to fetch"));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Coba lagi" })));
    expect(screen.getByText(/Failed to fetch/)).toBeInTheDocument();
    reviewResponse = () => new Response("x", { status: 502 });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Coba lagi" })));
    expect(screen.getByText(/Gagal memuat halaman review\./)).toBeInTheDocument();
    reviewResponse = () => Promise.reject("odd");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Coba lagi" })));
    expect(screen.getByText(/Terjadi kesalahan\./)).toBeInTheDocument();
  });
});

describe("review room: join gate", () => {
  beforeEach(() => {
    reviewResponse = () => json(200, gate());
  });
  const nameField = () => screen.getByLabelText(/Nama kamu/);
  const submit = () => act(async () => fireEvent.submit(nameField().closest("form")!));

  it("shows who invited and remembers the last name used on this device", async () => {
    localStorage.setItem("signoff_last_guest_name", "Budi");
    reviewResponse = () =>
      json(
        200,
        gate({ review_due_at: "2026-12-24T16:59:00Z", archived_at: "2026-11-20T00:00:00Z" })
      );
    await renderPage();
    expect(screen.getByText("Studio Senja mengundang kamu untuk review:")).toBeInTheDocument();
    expect(screen.getByText(/Target review:/)).toBeInTheDocument();
    expect(screen.getByText(/sedang diarsip/)).toBeInTheDocument();
    expect(nameField()).toHaveValue("Budi");
  });

  it("generic invite without a studio name; name is required", async () => {
    reviewResponse = () => json(200, gate({ studio_name: null }));
    await renderPage();
    expect(screen.getByText("Kamu diundang untuk mereview desain:")).toBeInTheDocument();
    fireEvent.change(nameField(), { target: { value: "   " } });
    await submit();
    expect(screen.getByRole("alert")).toHaveTextContent("Nama kamu wajib diisi.");
    expect(fetchMock.mock.calls.some((c) => String(c[0]).endsWith("/join"))).toBe(false);
  });

  it("joins with name and passcode (digits only), saves the name, opens the workspace", async () => {
    reviewResponse = () => json(200, gate({ has_passcode: true }));
    routes["POST /api/review/tok-live/join"] = () => {
      reviewResponse = () => json(200, { joined: true, ...joinedBundle });
      return json(200, { ok: true });
    };
    await renderPage();
    fireEvent.change(nameField(), { target: { value: "  Budi — KopiKita " } });
    const pass = screen.getByLabelText(/Passcode 4 Digit/);
    fireEvent.change(pass, { target: { value: "12a34" } });
    expect(pass).toHaveValue("1234");
    await submit();
    expect(sentBody("POST", "/api/review/tok-live/join")).toEqual({
      guestName: "Budi — KopiKita",
      passcode: "1234",
    });
    expect(localStorage.getItem("signoff_last_guest_name")).toBe("Budi — KopiKita");
    expect(await screen.findByText(/Bukan Budi — KopiKita\? Ganti nama/)).toBeInTheDocument();
  });

  it("wrong passcode shows the server message", async () => {
    routes["POST /api/review/tok-live/join"] = () => json(401, { error: "Passcode salah." });
    await renderPage();
    fireEvent.change(nameField(), { target: { value: "Budi" } });
    await submit();
    expect(screen.getByRole("alert")).toHaveTextContent("Passcode salah.");
    routes["POST /api/review/tok-live/join"] = () => json(500, {});
    await submit();
    expect(screen.getByRole("alert")).toHaveTextContent("Gagal masuk ke ruang review.");
  });

  it("too many attempts locks the button with a countdown", async () => {
    vi.useFakeTimers();
    try {
      routes["POST /api/review/tok-live/join"] = () => json(429, {});
      await renderPage();
      fireEvent.change(nameField(), { target: { value: "Budi" } });
      await submit();
      expect(screen.getByRole("alert")).toHaveTextContent("Terlalu banyak percobaan");
      expect(screen.getByText("Coba lagi dalam 15:00")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Buka Ruang Review" })).toBeDisabled();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1000);
      });
      expect(screen.getByText("Coba lagi dalam 14:59")).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("offline while joining shows a message instead of failing silently (bug fix)", async () => {
    routes["POST /api/review/tok-live/join"] = () =>
      Promise.reject(new TypeError("Failed to fetch"));
    await renderPage();
    fireEvent.change(nameField(), { target: { value: "Budi" } });
    await submit();
    expect(screen.getByRole("alert")).toHaveTextContent("Koneksi terputus");
    expect(screen.getByRole("button", { name: "Buka Ruang Review" })).toBeEnabled();
  });

  it("survives storage being blocked (private mode)", async () => {
    const get = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("SecurityError");
    });
    const set = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("SecurityError");
    });
    routes["POST /api/review/tok-live/join"] = () => {
      reviewResponse = () => json(200, { joined: true, ...joinedBundle });
      return json(200, {});
    };
    await renderPage();
    fireEvent.change(nameField(), { target: { value: "Budi" } });
    await submit();
    expect(await screen.findByText(/Ganti nama/)).toBeInTheDocument();
    get.mockRestore();
    set.mockRestore();
  });
});

describe("review room: joined", () => {
  it("first visit shows a 3-step guide once per device", async () => {
    await renderPage();
    expect(screen.getByText(/1\/3/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Lanjut" }));
    expect(screen.getByText(/2\/3/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Lanjut" }));
    fireEvent.click(screen.getByRole("button", { name: "Mengerti" }));
    expect(screen.queryByText(/3\/3/)).toBeNull();
    expect(localStorage.getItem("signoff_coach_seen")).toBe("1");
  });

  it("guide can be skipped or closed and stays hidden afterwards", async () => {
    const { unmount } = await (async () => {
      let r!: ReturnType<typeof render>;
      await act(async () => {
        r = render(
          <ToastProvider>
            <ClientReviewPage />
          </ToastProvider>
        );
      });
      return r;
    })();
    fireEvent.click(screen.getByRole("button", { name: "Lewati" }));
    unmount();
    await renderPage();
    expect(screen.queryByText(/1\/3/)).toBeNull();
    localStorage.clear();
  });

  it("guide close button works", async () => {
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Tutup panduan" }));
    expect(screen.queryByText(/1\/3/)).toBeNull();
  });

  it("switching name re-joins; Esc and Batal close the dialog", async () => {
    localStorage.setItem("signoff_coach_seen", "1");
    joinedBundle.project.has_passcode = true;
    routes["POST /api/review/tok-live/join"] = () => json(200, {});
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: /Ganti nama/ }));
    const dialog = screen.getByRole("dialog", { name: "Ganti nama" });
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Ganti nama" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Ganti nama/ }));
    fireEvent.click(
      within(screen.getByRole("dialog", { name: "Ganti nama" })).getByRole("button", {
        name: "Batal",
      })
    );
    expect(screen.queryByRole("dialog", { name: "Ganti nama" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Ganti nama/ }));
    const d = screen.getByRole("dialog", { name: "Ganti nama" });
    fireEvent.click(d);
    fireEvent.change(within(d).getByPlaceholderText("Nama lengkap kamu"), {
      target: { value: "Sari" },
    });
    fireEvent.change(within(d).getByPlaceholderText("Passcode 4 digit"), {
      target: { value: "99x99" },
    });
    await act(async () =>
      fireEvent.submit(within(d).getByPlaceholderText("Nama lengkap kamu").closest("form")!)
    );
    expect(sentBody("POST", "/api/review/tok-live/join")).toEqual({
      guestName: "Sari",
      passcode: "9999",
    });
    expect(screen.queryByRole("dialog", { name: "Ganti nama" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Ganti nama/ }));
    fireEvent.click(screen.getByRole("dialog", { name: "Ganti nama" }).parentElement!);
    expect(screen.queryByRole("dialog", { name: "Ganti nama" })).toBeNull();
    void dialog;
  });

  it("approve: success updates the version; failure keeps the dialog and shows why", async () => {
    localStorage.setItem("signoff_coach_seen", "1");
    routes["POST /api/review/tok-live/versions/demo-ver-v2/approve"] = () =>
      json(409, { error: "Hanya versi terbaru yang dapat disetujui." });
    await renderPage();
    fireEvent.click(screen.getAllByRole("button", { name: "Approve v2" })[0]);
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByRole("textbox"), { target: { value: "Budi — KopiKita" } });
    fireEvent.click(within(dialog).getByRole("checkbox"));
    await act(async () =>
      fireEvent.click(within(dialog).getByRole("button", { name: "Approve v2" }))
    );
    expect(
      await screen.findByText("Hanya versi terbaru yang dapat disetujui.")
    ).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    routes["POST /api/review/tok-live/versions/demo-ver-v2/approve"] = () =>
      json(200, {
        version: {
          status: "approved",
          approved_by_name: "Budi — KopiKita",
          approved_at: "2026-11-30T00:00:00Z",
          approval_method: "client_link",
        },
      });
    await act(async () =>
      fireEvent.click(
        within(screen.getByRole("dialog")).getByRole("button", { name: "Approve v2" })
      )
    );
    expect(await screen.findByRole("region", { name: "Bukti ACC v2" })).toBeInTheDocument();
    expect(sentBody("POST", "/api/review/tok-live/versions/demo-ver-v2/approve")).toEqual({
      confirmName: "Budi — KopiKita",
      agreed: true,
    });
  });

  it("submitting drafts refetches; a failure is shown once and does not crash", async () => {
    localStorage.setItem("signoff_coach_seen", "1");
    joinedBundle.pins.find((p) => p.id === "demo-pin-2")!.submitted_at = null;
    routes["POST /api/review/tok-live/pins/submit"] = () =>
      json(400, { error: "Versi sudah di-ACC." });
    await renderPage();
    await act(async () => fireEvent.click(screen.getAllByRole("button", { name: /Kirim/ })[0]));
    expect(await screen.findByText("Versi sudah di-ACC.")).toBeInTheDocument();

    routes["POST /api/review/tok-live/pins/submit"] = () => json(200, { submittedCount: 1 });
    const before = fetchMock.mock.calls.filter((c) => c[0] === "/api/review/tok-live").length;
    await act(async () => fireEvent.click(screen.getAllByRole("button", { name: /Kirim/ })[0]));
    expect(fetchMock.mock.calls.filter((c) => c[0] === "/api/review/tok-live").length).toBe(
      before + 1
    );
  });

  it("client can accept an extra-round Change Order to update contract badge and unlock quota", async () => {
    localStorage.setItem("signoff_coach_seen", "1");
    joinedBundle.project.contract_config = {
      contractAmountIdr: 15_000_000,
      includedRevisionRounds: 2,
      extraRoundPriceIdr: 1_500_000,
    };
    joinedBundle.changeOrders = [
      {
        id: "22222222-2222-4222-8222-222222222222",
        project_id: joinedBundle.project.id,
        pin_id: null,
        kind: "extra_round",
        title: "Putaran tambahan v3",
        amount_idr: 1_500_000,
        extra_rounds: 1,
        status: "proposed",
        proposed_by_name: "Raka — Studio Senja",
        accepted_by_name: null,
        accepted_at: null,
        declined_at: null,
        created_at: "2026-12-07T00:00:00Z",
      },
    ];
    routes["POST /api/review/tok-live/change-orders/22222222-2222-4222-8222-222222222222/respond"] =
      () =>
        json(200, {
          changeOrder: {
            ...joinedBundle.changeOrders![0],
            status: "accepted",
            accepted_by_name: "Budi — KopiKita",
            accepted_at: "2026-12-07T01:00:00Z",
          },
          contract_config: {
            contractAmountIdr: 16_500_000,
            includedRevisionRounds: 3,
            extraRoundPriceIdr: 1_500_000,
          },
        });

    await renderPage();
    expect(screen.getByTestId("contract-quota-badge")).toHaveTextContent(
      "Kontrak: Rp 15.000.000 • Sisa Kuota Revisi: 0 / 2"
    );
    expect(screen.queryByRole("button", { name: "Pin" })).toBeNull();

    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: "Setujui Biaya Tambahan" }))
    );

    expect(
      sentBody(
        "POST",
        "/api/review/tok-live/change-orders/22222222-2222-4222-8222-222222222222/respond"
      )
    ).toEqual({ decision: "accepted" });
    expect(screen.getByTestId("contract-quota-badge")).toHaveTextContent(
      "Kontrak: Rp 16.500.000 • Sisa Kuota Revisi: 1 / 3"
    );
    expect(screen.getByRole("button", { name: "Pin" })).toBeInTheDocument();
  });

  it("realtime: refetches on signals, announces a new version, drops to the gate when the session ends", async () => {
    localStorage.setItem("signoff_coach_seen", "1");
    await renderPage();
    const v3 = { ...joinedBundle.versions[1], id: "demo-ver-v3", label: "v3", version_number: 3 };
    reviewResponse = () =>
      json(200, { joined: true, ...joinedBundle, versions: [...joinedBundle.versions, v3] });
    await act(async () => {
      await h.onSignal!(new Set(["version_created"]));
    });
    expect(screen.getByRole("button", { name: "Lihat v3" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Nanti" }));
    expect(screen.queryByRole("button", { name: "Lihat v3" })).toBeNull();

    reviewResponse = () => json(500, {});
    await act(async () => {
      await h.onSignal!(new Set(["pin_updated"]));
    });
    expect(screen.getByRole("button", { name: /Ganti nama/ })).toBeInTheDocument();

    reviewResponse = () => Promise.reject(new TypeError("offline"));
    await act(async () => {
      await h.onSignal!(new Set(["resync"]));
    });
    expect(screen.getByRole("button", { name: /Ganti nama/ })).toBeInTheDocument();

    reviewResponse = () => json(200, gate());
    await act(async () => {
      await h.onSignal!(new Set(["resync"]));
    });
    expect(screen.getByRole("button", { name: "Buka Ruang Review" })).toBeInTheDocument();
  });

  it("realtime: a deleted/rotated link while viewing shows the inactive screen", async () => {
    localStorage.setItem("signoff_coach_seen", "1");
    await renderPage();
    reviewResponse = () => json(404, {});
    await act(async () => {
      await h.onSignal!(new Set(["project_archived"]));
    });
    expect(screen.getByText(/Minta link terbaru dari desainer/)).toBeInTheDocument();
  });

  it("refreshes signed image URLs every 50 minutes", async () => {
    vi.useFakeTimers();
    try {
      localStorage.setItem("signoff_coach_seen", "1");
      await renderPage();
      const count = () =>
        fetchMock.mock.calls.filter((c) => c[0] === "/api/review/tok-live").length;
      const before = count();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(50 * 60 * 1000);
      });
      expect(count()).toBe(before + 1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("opens a deep link to a pin", async () => {
    localStorage.setItem("signoff_coach_seen", "1");
    h.params = new URLSearchParams("frame=demo-frame-v2-hero&pin=demo-pin-2");
    await renderPage();
    await waitFor(() => expect(screen.getAllByText(/Antar 25 Menit/).length).toBeGreaterThan(0));
  });
});

describe("review room: pin and comment actions", () => {
  beforeEach(() => {
    localStorage.setItem("signoff_coach_seen", "1");
    h.params = new URLSearchParams("pin=demo-pin-2");
  });
  const PIN = "/api/review/tok-live/pins/demo-pin-2";

  it("places a draft pin; a failure shows why and keeps the text", async () => {
    const { placePin } = await import("./helpers/workspace-actions");
    const pinTemplate = joinedBundle.pins.find((p) => p.id === "demo-pin-2")!;
    routes["POST /api/review/tok-live/pins"] = () =>
      json(201, { pin: { ...pinTemplate, id: "new-pin", pin_number: 9, submitted_at: null } });
    await renderPage();
    await placePin("01. Hero & Menu Desktop", "Logo kurang besar");
    expect(sentBody("POST", "/api/review/tok-live/pins")).toMatchObject({
      frameId: "demo-frame-v2-hero",
      kind: "point",
      body: "Logo kurang besar",
    });
    expect(
      (await screen.findAllByRole("button", { name: /Kirim Semua Feedback \(1\)|Kirim \(1\)/ }))
        .length
    ).toBeGreaterThan(0);

    routes["POST /api/review/tok-live/pins"] = () => json(409, { error: "Versi v2 sudah di-ACC." });
    await placePin("01. Hero & Menu Desktop", "Lagi");
    expect(await screen.findByText("Versi v2 sudah di-ACC.")).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/Tulis revisi spesifik/)).toHaveValue("Lagi");

    routes["POST /api/review/tok-live/pins"] = () => Promise.reject(new TypeError("offline"));
    await act(async () =>
      fireEvent.click(
        screen
          .getAllByRole("button", { name: "Simpan" })
          .find((b) => b.closest("form")?.querySelector("textarea"))!
      )
    );
    expect(await screen.findByText(/Koneksi terputus/)).toBeInTheDocument();
  });

  it("replies, edits and deletes own comments; failures keep the text", async () => {
    const { reply, editFirstComment, deleteFirstComment } =
      await import("./helpers/workspace-actions");
    const c = joinedBundle.pins.find((p) => p.id === "demo-pin-2")!.comments[0];
    routes[`POST ${PIN}/comments`] = () => json(500, { error: "Gagal simpan balasan." });
    await renderPage();
    const box = await reply("Oke ditunggu");
    expect(await screen.findByText("Gagal simpan balasan.")).toBeInTheDocument();
    expect(box).toHaveValue("Oke ditunggu");

    routes[`POST ${PIN}/comments`] = () =>
      json(201, { comment: { ...c, id: "c-new", body: "Oke ditunggu" } });
    await reply("Oke ditunggu");
    expect(box).toHaveValue("");
    expect(screen.getAllByText("Oke ditunggu").length).toBeGreaterThan(0);

    routes[`PATCH /api/review/tok-live/comments/${c.id}`] = () =>
      json(400, { error: "Komentar tidak boleh kosong." });
    await editFirstComment("Ralat");
    expect(await screen.findByText("Komentar tidak boleh kosong.")).toBeInTheDocument();
    routes[`PATCH /api/review/tok-live/comments/${c.id}`] = () =>
      json(200, { comment: { ...c, body: "Ralat final", edited_at: new Date().toISOString() } });
    await editFirstComment("Ralat final");
    expect(screen.getAllByText("Ralat final").length).toBeGreaterThan(0);

    routes[`DELETE /api/review/tok-live/comments/${c.id}`] = () =>
      json(403, { error: "Bukan komentar kamu." });
    await deleteFirstComment();
    expect(await screen.findByText("Bukan komentar kamu.")).toBeInTheDocument();
    routes[`DELETE /api/review/tok-live/comments/${c.id}`] = () =>
      json(200, { comment: { ...c, deleted_at: "now" } });
    await deleteFirstComment();
    expect(screen.queryByText("Ralat final")).toBeNull();
  });

  it("reopens own resolved pin; refusal is shown", async () => {
    joinedBundle.pins.find((p) => p.id === "demo-pin-2")!.status = "resolved";
    routes[`PATCH ${PIN}`] = () => json(403, { error: "Kamu tidak memiliki izin." });
    await renderPage();
    const reopen = screen
      .getAllByRole("button")
      .find((b) => /Buka lagi|Buka ulang/i.test(b.textContent ?? ""))!;
    await act(async () => fireEvent.click(reopen));
    expect(await screen.findByText("Kamu tidak memiliki izin.")).toBeInTheDocument();
    routes[`PATCH ${PIN}`] = () => json(200, { pin: { status: "open" } });
    await act(async () => fireEvent.click(reopen));
    expect(sentBody("PATCH", PIN)).toEqual({ status: "open" });
  });

  it("deletes own draft; a refusal keeps it and shows why", async () => {
    joinedBundle.pins.find((p) => p.id === "demo-pin-2")!.submitted_at = null;
    routes[`DELETE ${PIN}`] = () => json(403, { error: "Hanya draft milik sendiri." });
    await renderPage();
    const del = () =>
      screen
        .getAllByRole("button")
        .filter((b) => /Hapus/.test(b.textContent ?? "") && b.textContent !== "Hapus")
        .pop()!;
    await act(async () => fireEvent.click(del()));
    expect(await screen.findByText("Hanya draft milik sendiri.")).toBeInTheDocument();
    routes[`DELETE ${PIN}`] = () => json(200, { deleted: true });
    await act(async () => fireEvent.click(del()));
    expect(
      fetchMock.mock.calls.filter((c) => c[0] === PIN && c[1]?.method === "DELETE")
    ).toHaveLength(2);
  });
});
