// @vitest-environment node
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeAdmin, routeDb, type FakeAdmin, type QueryState } from "./helpers/fake-supabase";

const h = vi.hoisted(() => ({
  fake: null as unknown as FakeAdmin,
  actor: vi.fn(),
  owner: vi.fn(),
  broadcast: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminSupabaseClient: () => h.fake.client }));
vi.mock("@/lib/supabase/broadcast", () => ({
  broadcastReviewEvent: (...a: unknown[]) => h.broadcast(...a),
}));
vi.mock("@/lib/security/actor", () => ({
  getReviewActor: () => h.actor(),
  getAuthenticatedOwner: () => h.owner(),
  getRequestIp: () => "203.0.113.9",
}));

import { POST as pinsPost } from "@/app/api/review/[token]/pins/route";
import { POST as submitPost } from "@/app/api/review/[token]/pins/submit/route";
import { POST as joinPost } from "@/app/api/review/[token]/join/route";
import { POST as finalizePost } from "@/app/api/projects/[id]/versions/route";
import { hashPasscode } from "@/lib/security/guest-session";

const project = {
  id: "proj-1",
  owner_id: "owner-1",
  title: "K",
  share_token: "tok",
  archived_at: null as string | null,
  passcode_hash: null as string | null,
};
const GUEST = { role: "client", name: "Budi", guestId: "g-1" };
const OWNER_ACTOR = { role: "owner", name: "Raka", ownerId: "owner-1" };
const req = (body: unknown) =>
  new NextRequest("https://signoff.test/x", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
const tok = { params: Promise.resolve({ token: "tok" }) };

beforeEach(() => {
  h.fake = createFakeAdmin();
  h.actor.mockReset().mockResolvedValue(GUEST);
  h.owner.mockReset().mockResolvedValue({ id: "owner-1", email: "o@x.test", studioName: null });
  h.broadcast.mockReset();
  process.env.GUEST_SESSION_SECRET = "unit-test-guest-secret-0123456789";
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("POST pins: validation and version rules", () => {
  const v1 = { id: "ver-1", version_number: 1, status: "in_review", label: "v1" };

  it("400 when frame or body is missing", async () => {
    h.fake.setHandler(routeDb({ projects: { data: project } }));
    expect((await pinsPost(req({ frameId: "", body: "x" }), tok)).status).toBe(400);
    expect((await pinsPost(req({ frameId: "f1", body: "   " }), tok)).status).toBe(400);
    expect((await pinsPost(req({ frameId: "f1" }), tok)).status).toBe(400);
  });

  it("404 for a frame from another project", async () => {
    h.fake.setHandler(
      routeDb({
        projects: { data: project },
        pins: { count: 0 },
        pin_comments: { count: 0 },
        design_frames: { data: null },
      })
    );
    expect((await pinsPost(req({ frameId: "f-other", body: "x" }), tok)).status).toBe(404);
  });

  it("429 when a guest floods feedback", async () => {
    h.fake.setHandler(
      routeDb({ projects: { data: project }, pins: { count: 25 }, pin_comments: { count: 10 } })
    );
    const res = await pinsPost(req({ frameId: "f1", body: "x" }), tok);
    expect(res.status).toBe(429);
    expect((await res.json()).code).toBe("SLOW_DOWN");
  });

  it("409 when pinning an older version after a newer one exists (bug fix)", async () => {
    h.fake.setHandler(
      routeDb({
        projects: { data: project },
        pins: { count: 0 },
        pin_comments: { count: 0 },
        design_frames: { data: { id: "f1", version_id: "ver-1", project_id: "proj-1" } },
        design_versions: (s: QueryState) =>
          s.terminal === "single" ? { data: v1 } : { data: { id: "ver-2" } },
      })
    );
    const res = await pinsPost(req({ frameId: "f1", body: "Revisi lama" }), tok);
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe("NOT_LATEST_VERSION");
    expect(h.fake.rpc).not.toHaveBeenCalled();
  });

  it("box pins clamp size; unknown category falls back to general; rpc errors are 500", async () => {
    h.actor.mockResolvedValue(OWNER_ACTOR);
    h.fake.setHandler(
      routeDb({
        projects: { data: project },
        design_frames: { data: { id: "f1", version_id: "ver-1", project_id: "proj-1" } },
        design_versions: (s: QueryState) =>
          s.terminal === "single" ? { data: v1 } : { data: null },
      })
    );
    h.fake.rpc.mockResolvedValueOnce({ data: null, error: { message: "boom" } });
    const res = await pinsPost(
      req({
        frameId: "f1",
        body: "x",
        kind: "box",
        wNorm: 5,
        hNorm: -1,
        xNorm: "abc",
        category: "weird",
      }),
      tok
    );
    expect(res.status).toBe(500);
    expect(h.fake.rpc).toHaveBeenCalledWith(
      "create_pin",
      expect.objectContaining({
        p_kind: "box",
        p_category: "general",
        p_w_norm: 1,
        p_h_norm: 0,
        p_x_norm: 0,
      })
    );
  });
});

describe("POST pins/submit: edge cases", () => {
  it("403 for the designer (no drafts to send)", async () => {
    h.actor.mockResolvedValue(OWNER_ACTOR);
    h.fake.setHandler(routeDb({ projects: { data: project } }));
    expect((await submitPost(req({}), tok)).status).toBe(403);
  });

  it("all drafts on approved versions: nothing sent, skipped reported", async () => {
    h.fake.setHandler(
      routeDb({
        projects: { data: project },
        "pins:select": {
          data: [
            { id: "d1", design_frames: { version_id: "ver-1" } },
            { id: "d2", design_frames: { version_id: "ver-gone" } },
          ],
        },
        design_versions: { data: [{ id: "ver-1", status: "approved", label: "v1" }] },
      })
    );
    expect(await (await submitPost(req({}), tok)).json()).toEqual({
      submittedCount: 0,
      byVersion: {},
      skippedByVersion: { v1: 1 },
    });
  });

  it("archived project blocks the whole submit", async () => {
    h.fake.setHandler(
      routeDb({
        projects: { data: { ...project, archived_at: "2026-11-01" } },
        "pins:select": { data: [{ id: "d1", design_frames: { version_id: "ver-1" } }] },
        design_versions: { data: [{ id: "ver-1", status: "in_review", label: "v1" }] },
      })
    );
    expect((await submitPost(req({}), tok)).status).toBe(409);
  });

  it("double submit race: nothing flipped → 0 sent; update error → 500", async () => {
    const base = {
      projects: { data: project },
      "pins:select": { data: [{ id: "d1", design_frames: { version_id: "ver-1" } }] },
      design_versions: { data: [{ id: "ver-1", status: "in_review", label: "v1" }] },
    };
    h.fake.setHandler(routeDb({ ...base, "pins:update": { data: [] } }));
    expect(await (await submitPost(req({}), tok)).json()).toEqual({
      submittedCount: 0,
      byVersion: {},
      skippedByVersion: {},
    });
    h.fake.setHandler(routeDb({ ...base, "pins:update": { data: null, error: { message: "x" } } }));
    expect((await submitPost(req({}), tok)).status).toBe(500);
  });
});

describe("POST join: passcode countdown", () => {
  it("wrong passcode reports remaining attempts; last one is rate limited", async () => {
    h.actor.mockResolvedValue(null);
    const withPass = { ...project, passcode_hash: hashPasscode("1234") };
    h.fake.setHandler(routeDb({ projects: { data: withPass }, join_attempts: { count: 2 } }));
    const res = await joinPost(req({ guestName: "Budi", passcode: "0000" }), tok);
    expect(res.status).toBe(401);
    expect((await res.json()).error).toMatch(/Sisa percobaan: \d dari \d/);

    h.fake.setHandler(routeDb({ projects: { data: withPass }, join_attempts: { count: 99 } }));
    expect((await joinPost(req({ guestName: "Budi", passcode: "0000" }), tok)).status).toBe(429);
  });

  it("500 when the database throws", async () => {
    h.fake.setHandler(() => {
      throw new Error("down");
    });
    expect((await joinPost(req({ guestName: "Budi" }), tok)).status).toBe(500);
  });
});

describe("POST versions (finalize): payload checks", () => {
  const id = { params: Promise.resolve({ id: "proj-1" }) };
  const vid = "11111111-1111-4111-8111-111111111111";
  const fid = "22222222-2222-4222-8222-222222222222";
  beforeEach(() => h.fake.setHandler(routeDb({ projects: { data: project } })));

  it.each([
    ["no frames", { versionId: vid, frames: [] }],
    ["bad version id", { versionId: "x", frames: [{}] }],
    ["broken JSON", "{"],
  ])("400 for %s", async (_n, body) => {
    expect((await finalizePost(req(body), id)).status).toBe(400);
  });

  it("400 for more than 30 frames", async () => {
    const frames = Array.from({ length: 31 }, () => ({ frameId: fid, path: "p" }));
    expect((await finalizePost(req({ versionId: vid, frames }), id)).status).toBe(400);
  });

  it("rejects invalid or duplicate frames and removes the uploaded files", async () => {
    const path = `projects/proj-1/versions/${vid}/${fid}.png`;
    let res = await finalizePost(req({ versionId: vid, frames: [{ frameId: "nope", path }] }), id);
    expect(res.status).toBe(400);
    expect(h.fake.storageBucket.remove).toHaveBeenCalledWith([path]);

    res = await finalizePost(
      req({
        versionId: vid,
        frames: [
          { frameId: fid, path },
          { frameId: fid, path },
        ],
      }),
      id
    );
    expect((await res.json()).error).toMatch(/duplikat/);
  });
});
