import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { createInitialDemoBundle } from "@/lib/demo/demo-store";
import type { ReviewBundle } from "@/lib/domain/types";
import {
  editFirstComment,
  deleteFirstComment,
  placePin,
  reply,
  stubImageLoading,
} from "./helpers/workspace-actions";

const h = vi.hoisted(() => ({ upload: vi.fn(), params: new URLSearchParams("pin=demo-pin-3") }));
const routeParams = { id: "proj-1" };
const router = { replace: vi.fn(), push: vi.fn(), refresh: vi.fn() };
vi.mock("next/navigation", () => ({
  useParams: () => routeParams,
  useRouter: () => router,
  useSearchParams: () => h.params,
}));
vi.mock("@/lib/supabase/use-review-realtime", () => ({
  useReviewRealtime: () => ({ presenceMembers: [], connectionState: "connected" }),
}));
vi.mock("@/lib/upload/upload-client", () => ({
  uploadDesignVersion: (...a: unknown[]) => h.upload(...a),
}));

import OwnerProjectWorkspacePage from "@/app/projects/[id]/page";
import { ToastProvider } from "@/components/providers/ToastProvider";

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
let bundle: ReviewBundle;
const routes: Record<string, () => Response | Promise<Response>> = {};
let fetchMock: ReturnType<typeof vi.fn>;
const PIN = "/api/review/tok-live/pins/demo-pin-3";

beforeEach(() => {
  h.upload.mockReset().mockResolvedValue(undefined);
  bundle = createInitialDemoBundle("owner");
  bundle.project.share_token = "tok-live";
  for (const k of Object.keys(routes)) delete routes[k];
  fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const key = `${init?.method ?? "GET"} ${url}`;
    if (routes[key]) return routes[key]();
    if (key === "GET /api/projects/proj-1") return json(200, bundle);
    return json(200, {});
  });
  vi.stubGlobal("fetch", fetchMock);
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

describe("owner workspace: pin and comment actions", () => {
  it("owner pins go live immediately; failures show the reason", async () => {
    const tpl = bundle.pins.find((p) => p.id === "demo-pin-3")!;
    routes["POST /api/review/tok-live/pins"] = () =>
      json(201, { pin: { ...tpl, id: "p-new", pin_number: 10, status: "open" } });
    await renderPage();
    await placePin("01. Hero & Menu Desktop", "Catatan internal");
    expect(lastBody("POST", "/api/review/tok-live/pins")).toMatchObject({
      frameId: "demo-frame-v2-hero",
      body: "Catatan internal",
    });

    routes["POST /api/review/tok-live/pins"] = () =>
      json(409, { error: "Proyek ini sudah diarsip." });
    await placePin("01. Hero & Menu Desktop", "Lagi");
    expect(await screen.findByText("Proyek ini sudah diarsip.")).toBeInTheDocument();
  });

  it("reply, edit and delete own comment with failure paths", async () => {
    const c = bundle.pins.find((p) => p.id === "demo-pin-3")!.comments[0];
    routes[`POST ${PIN}/comments`] = () => json(500, {});
    await renderPage();
    const box = await reply("Sudah diperbaiki");
    expect(await screen.findByText("Permintaan gagal diproses.")).toBeInTheDocument();
    expect(box).toHaveValue("Sudah diperbaiki");
    routes[`POST ${PIN}/comments`] = () =>
      json(201, { comment: { ...c, id: "c-new", body: "Sudah diperbaiki" } });
    await reply("Sudah diperbaiki");
    expect(box).toHaveValue("");

    routes[`PATCH /api/review/tok-live/comments/${c.id}`] = () =>
      json(409, { error: "Komentar yang sudah dihapus tidak bisa diedit." });
    await editFirstComment("Ralat");
    expect(
      await screen.findByText("Komentar yang sudah dihapus tidak bisa diedit.")
    ).toBeInTheDocument();
    routes[`PATCH /api/review/tok-live/comments/${c.id}`] = () =>
      json(200, { comment: { ...c, body: "Ralat ok" } });
    await editFirstComment("Ralat ok");
    expect(screen.getAllByText("Ralat ok").length).toBeGreaterThan(0);

    routes[`DELETE /api/review/tok-live/comments/${c.id}`] = () => json(500, { error: "Gagal." });
    await deleteFirstComment();
    expect(await screen.findByText("Gagal.")).toBeInTheDocument();
    routes[`DELETE /api/review/tok-live/comments/${c.id}`] = () => json(200, {});
    await deleteFirstComment();
  });

  it("status change, passcode and rotate failures toast", async () => {
    routes[`PATCH ${PIN}`] = () => json(409, { error: "Versi terkunci." });
    routes["PATCH /api/projects/proj-1"] = () =>
      json(400, { error: "Passcode harus 4 digit angka." });
    routes["POST /api/projects/proj-1/rotate-token"] = () => json(500, {});
    await renderPage();
    await act(async () =>
      fireEvent.click(screen.getAllByRole("button", { name: /Tandai dikerjakan/ })[0])
    );
    expect(await screen.findByText("Versi terkunci.")).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole("button", { name: /Bagikan/ })[0]);
    const panel = await screen.findByRole("dialog");
    fireEvent.change(within(panel).getByPlaceholderText("Passcode baru (4 digit)"), {
      target: { value: "1234" },
    });
    await act(async () => fireEvent.click(within(panel).getByRole("button", { name: "Simpan" })));
    expect(await screen.findByText("Passcode harus 4 digit angka.")).toBeInTheDocument();
    fireEvent.click(within(panel).getByRole("button", { name: /Buat link baru/ }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Ya, ganti link" })));
    expect(await screen.findByText("Permintaan gagal diproses.")).toBeInTheDocument();
  });

  it("upload failure shows the reason; success refreshes and toasts", async () => {
    URL.createObjectURL = vi.fn(() => "blob:x");
    URL.revokeObjectURL = vi.fn();
    stubImageLoading();
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: /Upload versi baru/ }));
    await screen.findByText(/Upload versi baru \(/);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    await act(async () => {
      fireEvent.change(input, {
        target: { files: [new File(["x"], "home.png", { type: "image/png" })] },
      });
      await new Promise((r) => setTimeout(r, 50));
    });
    h.upload.mockRejectedValueOnce(new Error("Upload ditolak server."));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Simpan v3" })));
    expect((await screen.findAllByText("Upload ditolak server.")).length).toBeGreaterThan(0);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Simpan v3" })));
    expect(await screen.findByText("Versi baru berhasil diunggah!")).toBeInTheDocument();
    expect(h.upload).toHaveBeenCalledWith(
      "proj-1",
      expect.objectContaining({ frames: expect.any(Array) })
    );
  });
});
