// @vitest-environment node
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type * as ActorModule from "@/lib/security/actor";
import { createFakeAdmin, routeDb, type FakeAdmin, type QueryState } from "./helpers/fake-supabase";

const h = vi.hoisted(() => ({
  fake: null as unknown as FakeAdmin,
  owner: vi.fn(),
  actor: vi.fn(),
  broadcast: vi.fn(),
  exchange: vi.fn(),
  serverClient: true,
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminSupabaseClient: () => h.fake.client }));
vi.mock("@/lib/supabase/broadcast", () => ({
  broadcastReviewEvent: (...a: unknown[]) => h.broadcast(...a),
}));
vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: async () =>
    h.serverClient ? { auth: { exchangeCodeForSession: h.exchange } } : null,
}));
vi.mock("@/lib/security/actor", async (orig) => ({
  ...(await orig<typeof ActorModule>()),
  getAuthenticatedOwner: () => h.owner(),
  getReviewActor: () => h.actor(),
}));

import { GET as projectsGet, POST as projectsPost } from "@/app/api/projects/route";
import {
  GET as projectGet,
  PATCH as projectPatch,
  DELETE as projectDelete,
} from "@/app/api/projects/[id]/route";
import { POST as seenPost } from "@/app/api/projects/[id]/seen/route";
import { POST as rotatePost } from "@/app/api/projects/[id]/rotate-token/route";
import { PATCH as framesPatch } from "@/app/api/projects/[id]/versions/[versionId]/frames/route";
import { PATCH as versionPatch } from "@/app/api/projects/[id]/versions/[versionId]/route";
import { GET as reviewGet } from "@/app/api/review/[token]/route";
import {
  GET as accountGet,
  PATCH as accountPatch,
  DELETE as accountDelete,
} from "@/app/api/account/route";
import { GET as authCallback } from "@/app/auth/callback/route";
import { verifyPasscode } from "@/lib/security/guest-session";

const OWNER = { id: "owner-1", email: "Owner@Studio.test", studioName: "Studio Satu" };
const project = {
  id: "proj-1",
  owner_id: "owner-1",
  title: "KopiKita Redesign",
  client_name: "Budi",
  share_token: "tok-live",
  passcode_hash: null as string | null,
  contract_config: null,
  review_due_at: null,
  owner_last_viewed_at: null as string | null,
  archived_at: null as string | null,
  created_at: "2026-11-01T00:00:00Z",
};

function req(url: string, method = "GET", body?: unknown) {
  return new NextRequest(`https://signoff.test${url}`, {
    method,
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });
}
const params = <T>(p: T) => ({ params: Promise.resolve(p) });
const ownedProject = (extra: Partial<typeof project> = {}) => ({
  "projects:select": { data: { ...project, ...extra } },
});

beforeEach(() => {
  h.fake = createFakeAdmin();
  h.owner.mockReset().mockResolvedValue(OWNER);
  h.actor.mockReset().mockResolvedValue(null);
  h.broadcast.mockReset();
  h.exchange.mockReset().mockResolvedValue({ error: null });
  h.serverClient = true;
  process.env.GUEST_SESSION_SECRET = "unit-test-guest-secret-0123456789";
});

describe("GET /api/projects", () => {
  it("401 when signed out", async () => {
    h.owner.mockResolvedValue(null);
    expect((await projectsGet()).status).toBe(401);
  });

  it("returns [] without extra queries when the owner has no projects", async () => {
    const res = await projectsGet();
    expect(await res.json()).toEqual({ projects: [] });
    expect(h.fake.calls).toHaveLength(1);
  });

  it("computes latest version, open pins, new client feedback and sorts by activity", async () => {
    const viewedAt = "2026-11-10T00:00:00Z";
    h.fake.setHandler(
      routeDb({
        projects: {
          data: [
            {
              ...project,
              id: "old",
              passcode_hash: "x",
              owner_last_viewed_at: viewedAt,
              created_at: "2026-10-01T00:00:00Z",
            },
            { ...project, id: "quiet", created_at: "2026-11-05T00:00:00Z" },
          ],
        },
        design_versions: {
          data: [
            { id: "v2", project_id: "old", version_number: 2 },
            { id: "v1", project_id: "old", version_number: 1 },
          ],
        },
        pins: {
          data: [
            {
              id: "p1",
              project_id: "old",
              status: "open",
              author_role: "client",
              submitted_at: "2026-11-11T00:00:00Z",
            },
            {
              id: "p2",
              project_id: "old",
              status: "resolved",
              author_role: "client",
              submitted_at: "2026-11-09T00:00:00Z",
            },
            {
              id: "p3",
              project_id: "old",
              status: "open",
              author_role: "owner",
              submitted_at: "2026-11-12T00:00:00Z",
            },
          ],
        },
        pin_comments: {
          data: [
            {
              id: "c1",
              project_id: "old",
              pin_id: "p2",
              author_role: "client",
              created_at: "2026-11-12T00:00:00Z",
            },
            {
              id: "c2",
              project_id: "old",
              pin_id: "p2",
              author_role: "owner",
              created_at: "2026-11-12T00:00:00Z",
            },
            {
              id: "c3",
              project_id: "old",
              pin_id: "draft-pin",
              author_role: "client",
              created_at: "2026-11-12T00:00:00Z",
            },
            {
              id: "c4",
              project_id: "old",
              pin_id: "p1",
              author_role: "client",
              created_at: "2026-11-01T00:00:00Z",
            },
          ],
        },
        project_activity: { data: [{ project_id: "old", created_at: "2026-11-20T00:00:00Z" }] },
      })
    );
    const { projects } = await (await projectsGet()).json();
    expect(projects.map((p: { id: string }) => p.id)).toEqual(["old", "quiet"]);
    const [old, quiet] = projects;
    expect(old.latest_version.id).toBe("v2");
    expect(old.open_pin_count).toBe(2);
    // p1 (new client pin) + c1 (new client comment on a submitted pin)
    expect(old.new_feedback_count).toBe(2);
    expect(old.has_passcode).toBe(true);
    expect(old).not.toHaveProperty("passcode_hash");
    expect(old.last_activity_at).toBe("2026-11-20T00:00:00Z");
    expect(quiet).toMatchObject({
      latest_version: null,
      open_pin_count: 0,
      new_feedback_count: 0,
      last_activity_at: quiet.created_at,
    });
    // Draft pins are never counted.
    expect(h.fake.callsFor("pins")[0].notFilters).toEqual({ submitted_at: null });
  });

  it("500 without leaking the database error", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    h.fake.setHandler(() => ({
      data: null,
      error: { message: "permission denied for table projects" },
    }));
    const res = await projectsGet();
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain("permission denied");
  });
});

describe("POST /api/projects", () => {
  const created = { id: "new", title: "A" };
  beforeEach(() => h.fake.setHandler(routeDb({ "projects:insert": { data: created } })));

  it("401 when signed out", async () => {
    h.owner.mockResolvedValue(null);
    expect((await projectsPost(req("/api/projects", "POST", { title: "A" }))).status).toBe(401);
  });

  it.each([
    ["broken JSON", "{oops"],
    ["a JSON array", [1]],
    ["JSON null", "null"],
  ])("400 for %s instead of crashing", async (_n, body) => {
    const res = await projectsPost(req("/api/projects", "POST", body));
    expect(res.status).toBe(400);
  });

  it.each([
    [{ title: "" }, /Judul/],
    [{ title: "   " }, /Judul/],
    [{ title: "x".repeat(121) }, /Judul/],
    [{ title: 42 }, /Judul/],
    [{ title: "A", passcode: "12a4" }, /4 digit/],
    [{ title: "A", passcode: "12345" }, /4 digit/],
    [{ title: "A", review_due_at: "bukan tanggal" }, /masa lalu/],
    [{ title: "A", review_due_at: "2020-01-01T00:00:00Z" }, /masa lalu/],
    [{ title: "A", contract_config: { includedRevisionRounds: -1 } }, /Kuota putaran revisi/],
    [{ title: "A", contract_config: "invalid" }, /Format pengaturan kontrak/],
  ])("400 for %j", async (body, msg) => {
    const res = await projectsPost(req("/api/projects", "POST", body));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(msg);
  });

  it("creates with trimmed fields, a hashed passcode, a fresh share token and a profile row", async () => {
    const due = new Date(Date.now() + 86_400_000).toISOString();
    const res = await projectsPost(
      req("/api/projects", "POST", {
        title: "  KopiKita  ",
        client_name: " " + "B".repeat(100),
        passcode: " 1234 ",
        review_due_at: due,
      })
    );
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ project: created });
    expect(h.fake.callsFor("profiles", "upsert")[0].payload).toEqual({ id: "owner-1" });
    const ins = h.fake.callsFor("projects", "insert")[0].payload as Record<string, string>;
    expect(ins.title).toBe("KopiKita");
    expect(ins.client_name).toHaveLength(80);
    expect(ins.owner_id).toBe("owner-1");
    expect(ins.share_token).toMatch(/^[A-Za-z0-9_-]{16,}$/); // 96 random bits, URL-safe
    expect(ins.passcode_hash).not.toContain("1234");
    expect(verifyPasscode("1234", ins.passcode_hash)).toBe(true);
    expect(ins.review_due_at).toBe(due);
  });

  it("persists optional contract_config on project creation", async () => {
    const res = await projectsPost(
      req("/api/projects", "POST", {
        title: "Kontrak Proyek",
        contract_config: {
          contractAmountIdr: 15_000_000,
          includedRevisionRounds: 3,
          extraRoundPriceIdr: 1_500_000,
        },
      })
    );
    expect(res.status).toBe(201);
    const ins = h.fake.callsFor("projects", "insert")[0].payload as Record<string, unknown>;
    expect(ins.contract_config).toEqual({
      contractAmountIdr: 15_000_000,
      includedRevisionRounds: 3,
      extraRoundPriceIdr: 1_500_000,
    });
  });

  it("stores no passcode/client/due date when they are empty", async () => {
    await projectsPost(
      req("/api/projects", "POST", {
        title: "A",
        client_name: "  ",
        passcode: "",
        review_due_at: " ",
      })
    );
    const ins = h.fake.callsFor("projects", "insert")[0].payload as Record<string, unknown>;
    expect(ins).toMatchObject({ client_name: null, passcode_hash: null, review_due_at: null });
  });

  it("gives every project a different share token", async () => {
    await projectsPost(req("/api/projects", "POST", { title: "A" }));
    await projectsPost(req("/api/projects", "POST", { title: "B" }));
    const [a, b] = h.fake
      .callsFor("projects", "insert")
      .map((c) => (c.payload as { share_token: string }).share_token);
    expect(a).not.toBe(b);
  });

  it("500 when the insert fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    h.fake.setHandler(routeDb({ "projects:insert": { data: null, error: { message: "x" } } }));
    expect((await projectsPost(req("/api/projects", "POST", { title: "A" }))).status).toBe(500);
  });
});

describe("GET/PATCH/DELETE /api/projects/[id]", () => {
  it("GET 401 / 404 / bundle", async () => {
    h.owner.mockResolvedValueOnce(null);
    expect((await projectGet(req("/x"), params({ id: "proj-1" }))).status).toBe(401);
    expect((await projectGet(req("/x"), params({ id: "proj-1" }))).status).toBe(404);

    h.fake.setHandler(routeDb(ownedProject()));
    const body = await (await projectGet(req("/x"), params({ id: "proj-1" }))).json();
    expect(body.actor).toEqual({ role: "owner", name: "Studio Satu", ownerId: "owner-1" });
    expect(body.project.title).toBe("KopiKita Redesign");
  });

  it("GET names the owner by email, then a default, when there is no studio name", async () => {
    h.fake.setHandler(routeDb(ownedProject()));
    h.owner.mockResolvedValue({ ...OWNER, studioName: null });
    expect((await (await projectGet(req("/x"), params({ id: "proj-1" }))).json()).actor.name).toBe(
      OWNER.email
    );
    h.owner.mockResolvedValue({ ...OWNER, studioName: null, email: null });
    expect((await (await projectGet(req("/x"), params({ id: "proj-1" }))).json()).actor.name).toBe(
      "Desainer"
    );
  });

  describe("PATCH", () => {
    const patch = (body: unknown) =>
      projectPatch(req("/x", "PATCH", body), params({ id: "proj-1" }));
    beforeEach(() =>
      h.fake.setHandler(
        routeDb({
          ...ownedProject(),
          "projects:update": (s: QueryState) => ({
            data: { id: "proj-1", ...(s.payload as object) },
          }),
        })
      )
    );
    const updatePayload = () =>
      h.fake.callsFor("projects", "update")[0]?.payload as Record<string, unknown>;

    it("404 for someone else's project", async () => {
      h.fake.setHandler(routeDb({}));
      expect((await patch({ title: "A" })).status).toBe(404);
    });

    it.each([
      ["broken JSON", "{"],
      ["array", []],
      ["empty object", {}],
      ["unknown fields only", { owner_id: "hacker" }],
      ["blank title", { title: "  " }],
      ["long title", { title: "x".repeat(121) }],
      ["bad passcode", { passcode: "abcd" }],
      ["bad date", { review_due_at: "kapan-kapan" }],
      ["bad contract_config", { contract_config: { contractAmountIdr: -500 } }],
    ])("400 for %s", async (_n, body) => {
      expect((await patch(body)).status).toBe(400);
      expect(h.fake.callsFor("projects", "update")).toHaveLength(0);
    });

    it("never lets the payload change owner or share token", async () => {
      await patch({ title: "Baru", owner_id: "hacker", share_token: "mine" });
      expect(updatePayload()).toEqual({ title: "Baru" });
    });

    it("updates, clears and hashes fields", async () => {
      await patch({
        client_name: "  ",
        passcode: "4321",
        review_due_at: "2026-12-24T10:00:00+07:00",
      });
      const p = updatePayload();
      expect(p.client_name).toBeNull();
      expect(verifyPasscode("4321", p.passcode_hash as string)).toBe(true);
      expect(p.review_due_at).toBe("2026-12-24T03:00:00.000Z");

      h.fake.calls.length = 0;
      await patch({ client_name: " Budi ", passcode: null, review_due_at: "" });
      expect(updatePayload()).toEqual({
        client_name: "Budi",
        passcode_hash: null,
        review_due_at: null,
      });

      h.fake.calls.length = 0;
      await patch({ passcode: "", review_due_at: null });
      expect(updatePayload()).toEqual({ passcode_hash: null, review_due_at: null });

      h.fake.calls.length = 0;
      await patch({ passcode: 1234 });
      expect(verifyPasscode("1234", updatePayload().passcode_hash as string)).toBe(true);

      h.fake.calls.length = 0;
      await patch({
        contract_config: { contractAmountIdr: 12_000_000, includedRevisionRounds: 2 },
      });
      expect(updatePayload()).toEqual({
        contract_config: { contractAmountIdr: 12_000_000, includedRevisionRounds: 2 },
      });

      h.fake.calls.length = 0;
      await patch({ contract_config: null });
      expect(updatePayload()).toEqual({ contract_config: null });
    });

    it("archiving logs activity and tells the open review", async () => {
      const res = await patch({ archived: true });
      expect(res.status).toBe(200);
      expect(typeof updatePayload().archived_at).toBe("string");
      expect(h.fake.callsFor("project_activity", "insert")[0].payload).toMatchObject({
        action_type: "project_archived",
        actor_name: "Studio Satu",
      });
      expect(h.broadcast).toHaveBeenCalledWith("tok-live", "project_archived", { archived: true });
    });

    it("unarchiving logs project_unarchived", async () => {
      await patch({ archived: false });
      expect(updatePayload().archived_at).toBeNull();
      expect(h.fake.callsFor("project_activity", "insert")[0].payload).toMatchObject({
        action_type: "project_unarchived",
      });
      expect(h.broadcast).toHaveBeenCalledWith("tok-live", "project_archived", { archived: false });
    });

    it("does not broadcast for plain edits", async () => {
      await patch({ title: "Baru" });
      expect(h.broadcast).not.toHaveBeenCalled();
      expect(h.fake.callsFor("project_activity")).toHaveLength(0);
    });

    it("500 when the update fails", async () => {
      vi.spyOn(console, "error").mockImplementation(() => undefined);
      h.fake.setHandler(
        routeDb({ ...ownedProject(), "projects:update": { data: null, error: { message: "x" } } })
      );
      expect((await patch({ title: "A" })).status).toBe(500);
    });
  });

  describe("DELETE", () => {
    const del = (body?: unknown) =>
      projectDelete(req("/x", "DELETE", body), params({ id: "proj-1" }));
    beforeEach(() => h.fake.setHandler(routeDb(ownedProject())));

    it.each([
      [undefined],
      [{}],
      [{ confirmTitle: "kopikita redesign" }],
      [{ confirmTitle: "KopiKita" }],
    ])("400 when the typed title does not match exactly (%j)", async (body) => {
      expect((await del(body)).status).toBe(400);
      expect(h.fake.callsFor("projects", "delete")).toHaveLength(0);
      expect(h.fake.storageBucket.remove).not.toHaveBeenCalled();
    });

    it("accepts surrounding spaces and removes storage then the row", async () => {
      h.fake.setHandler(
        routeDb({ ...ownedProject(), design_frames: { data: [{ image_path: "a.png" }] } })
      );
      const res = await del({ confirmTitle: "  KopiKita Redesign " });
      expect(await res.json()).toEqual({ deleted: true });
      expect(h.fake.storageBucket.remove).toHaveBeenCalledWith(["a.png"]);
      expect(h.fake.callsFor("projects", "delete")[0].filters).toEqual({ id: "proj-1" });
    });

    it("keeps the row when Storage cleanup fails", async () => {
      vi.spyOn(console, "error").mockImplementation(() => undefined);
      h.fake.setHandler(
        routeDb({ ...ownedProject(), design_frames: { data: [{ image_path: "a.png" }] } })
      );
      h.fake.storageBucket.remove.mockResolvedValueOnce({
        data: null,
        error: { message: "down" },
      } as never);
      expect((await del({ confirmTitle: "KopiKita Redesign" })).status).toBe(500);
      expect(h.fake.callsFor("projects", "delete")).toHaveLength(0);
    });

    it("500 when the row delete fails", async () => {
      vi.spyOn(console, "error").mockImplementation(() => undefined);
      h.fake.setHandler(
        routeDb({ ...ownedProject(), "projects:delete": { error: { message: "fk" } } })
      );
      expect((await del({ confirmTitle: "KopiKita Redesign" })).status).toBe(500);
    });
  });
});

describe("POST seen / rotate-token", () => {
  it("seen: 401/404, then stamps owner_last_viewed_at", async () => {
    h.owner.mockResolvedValueOnce(null);
    expect((await seenPost(req("/x", "POST"), params({ id: "proj-1" }))).status).toBe(401);
    expect((await seenPost(req("/x", "POST"), params({ id: "proj-1" }))).status).toBe(404);

    h.fake.setHandler(routeDb(ownedProject()));
    const body = await (await seenPost(req("/x", "POST"), params({ id: "proj-1" }))).json();
    expect(h.fake.callsFor("projects", "update")[0].payload).toEqual({
      owner_last_viewed_at: body.owner_last_viewed_at,
    });
  });

  it("seen: 500 on update error", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    h.fake.setHandler(
      routeDb({ ...ownedProject(), "projects:update": { error: { message: "x" } } })
    );
    expect((await seenPost(req("/x", "POST"), params({ id: "proj-1" }))).status).toBe(500);
  });

  it("rotate-token: issues a new token and logs it", async () => {
    h.fake.setHandler(routeDb(ownedProject()));
    const { share_token } = await (
      await rotatePost(req("/x", "POST"), params({ id: "proj-1" }))
    ).json();
    expect(share_token).not.toBe("tok-live");
    expect(h.fake.callsFor("projects", "update")[0].payload).toEqual({ share_token });
    expect(h.fake.callsFor("project_activity", "insert")[0].payload).toMatchObject({
      action_type: "share_token_rotated",
    });
  });

  it("rotate-token: 401, 404 and 500 without logging", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    h.owner.mockResolvedValueOnce(null);
    expect((await rotatePost(req("/x", "POST"), params({ id: "proj-1" }))).status).toBe(401);
    expect((await rotatePost(req("/x", "POST"), params({ id: "proj-1" }))).status).toBe(404);
    h.fake.setHandler(
      routeDb({ ...ownedProject(), "projects:update": { error: { message: "x" } } })
    );
    expect((await rotatePost(req("/x", "POST"), params({ id: "proj-1" }))).status).toBe(500);
    expect(h.fake.callsFor("project_activity")).toHaveLength(0);
  });
});

describe("PATCH /api/projects/[id]/versions/[versionId]/frames", () => {
  const patch = (body: unknown, versionId = "ver-1") =>
    framesPatch(req("/x", "PATCH", body), params({ id: "proj-1", versionId }));
  const frames = [
    { id: "f1", sort_order: 0 },
    { id: "f2", sort_order: 1 },
  ];
  beforeEach(() =>
    h.fake.setHandler(
      routeDb({
        ...ownedProject(),
        design_versions: { data: { id: "ver-1" } },
        "design_frames:select": { data: frames },
      })
    )
  );

  it.each([
    ["broken JSON", "{"],
    ["no frames", {}],
    ["empty list", { frames: [] }],
    ["null", "null"],
  ])("400 for %s", async (_n, body) => expect((await patch(body)).status).toBe(400));

  it("400 for an oversized list", async () => {
    const many = Array.from({ length: 31 }, (_, i) => ({ id: `f${i}`, sortOrder: i }));
    expect((await patch({ frames: many })).status).toBe(400);
  });

  it("409 while the project is archived", async () => {
    h.fake.setHandler(routeDb(ownedProject({ archived_at: "2026-11-20T00:00:00Z" })));
    expect((await patch({ frames: [{ id: "f1", title: "A" }] })).status).toBe(409);
  });

  it("404 for a version of another project (no data leak, no broadcast)", async () => {
    h.fake.setHandler(
      routeDb({ ...ownedProject(), "design_frames:select": { data: [{ id: "foreign" }] } })
    );
    const res = await patch({ frames: [{ id: "f1", title: "A" }] }, "ver-other");
    expect(res.status).toBe(404);
    expect(JSON.stringify(await res.json())).not.toContain("foreign");
    expect(h.broadcast).not.toHaveBeenCalled();
  });

  it("renames and reorders only valid items, scoped to project and version", async () => {
    const res = await patch({
      frames: [
        { id: "f1", title: "  " + "T".repeat(130), sortOrder: 1 },
        { id: "f2", sortOrder: 1.5 },
        { id: 7, title: "nope" },
        null,
        "f3",
        { id: "f2", title: "   ", sortOrder: 0 },
      ],
    });
    expect(res.status).toBe(200);
    const ups = h.fake.callsFor("design_frames", "update");
    expect(ups).toHaveLength(2);
    expect((ups[0].payload as { title: string }).title).toHaveLength(120);
    expect(ups[0].filters).toEqual({ id: "f1", version_id: "ver-1", project_id: "proj-1" });
    expect(ups[1].payload).toEqual({ sort_order: 0 });
    expect(h.fake.callsFor("design_frames", "select")[0].filters).toEqual({
      version_id: "ver-1",
      project_id: "proj-1",
    });
    expect(h.broadcast).toHaveBeenCalledWith("tok-live", "frames_updated", {
      versionId: "ver-1",
      frames,
    });
  });

  it("returns [] when the reload yields nothing", async () => {
    h.fake.setHandler(
      routeDb({
        ...ownedProject(),
        design_versions: { data: { id: "ver-1" } },
        "design_frames:select": { data: null },
      })
    );
    expect(await (await patch({ frames: [{ id: "f1", title: "A" }] })).json()).toEqual({
      frames: [],
    });
  });
});

describe("PATCH /api/projects/[id]/versions/[versionId]", () => {
  const patch = (body: unknown) =>
    versionPatch(req("/x", "PATCH", body), params({ id: "proj-1", versionId: "ver-1" }));
  const seed = (version: unknown, extra = {}) =>
    h.fake.setHandler(
      routeDb({
        ...ownedProject(),
        "design_versions:select": { data: version },
        "design_versions:update": (s: QueryState) => ({
          data: { ...(version as object), ...(s.payload as object) },
        }),
        ...extra,
      })
    );

  it("broadcasts version_updated so the client sees 'Revisi diminta' live", async () => {
    seed({ id: "ver-1", status: "in_review", label: "v2" });
    const res = await patch({ status: "changes_requested" });
    expect(res.status).toBe(200);
    expect(h.broadcast).toHaveBeenCalledWith("tok-live", "version_updated", {
      versionId: "ver-1",
      status: "changes_requested",
    });
    expect(h.fake.callsFor("project_activity", "insert")[0].payload).toMatchObject({
      action_type: "changes_requested",
      metadata: { versionLabel: "v2" },
    });
  });

  it("notes-only edits are trimmed and not logged as revision requests", async () => {
    seed({ id: "ver-1", status: "in_review", label: "v2" });
    await patch({ notes: "  catatan  " });
    expect(h.fake.callsFor("design_versions", "update")[0].payload).toEqual({ notes: "catatan" });
    expect(h.fake.callsFor("project_activity")).toHaveLength(0);
  });

  it("409 for an approved version, 404 for an unknown one", async () => {
    seed({ id: "ver-1", status: "approved" });
    expect((await patch({ status: "in_review" })).status).toBe(409);
    seed(null);
    expect((await patch({ status: "in_review" })).status).toBe(404);
  });

  it.each([[{ status: "approved" }], [{ notes: 5 }], [{ notes: "x".repeat(5001) }], [{}], ["{"]])(
    "400 for %j",
    async (body) => {
      seed({ id: "ver-1", status: "in_review" });
      expect((await patch(body)).status).toBe(400);
    }
  );

  it("409 when archived, 500 when the update fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    h.fake.setHandler(routeDb(ownedProject({ archived_at: "2026-11-01T00:00:00Z" })));
    expect((await patch({ status: "in_review" })).status).toBe(409);
    seed(
      { id: "ver-1", status: "in_review" },
      { "design_versions:update": { data: null, error: { message: "x" } } }
    );
    expect((await patch({ status: "in_review" })).status).toBe(500);
  });
});

describe("GET /api/review/[token]", () => {
  const get = (token = "tok-live") => reviewGet(req("/x"), params({ token }));

  it("404 with the inactive-link message for an unknown or rotated token", async () => {
    const res = await get("tok-old");
    expect(res.status).toBe(404);
    expect((await res.json()).error).toBe("Link ini sudah tidak aktif.");
  });

  it("not joined yet: shows only the gate info, never pins or frames", async () => {
    h.fake.setHandler(
      routeDb({
        projects: { data: { ...project, passcode_hash: "secret-hash" } },
        profiles: { data: { studio_name: "Studio" } },
      })
    );
    const body = await (await get()).json();
    expect(body).toEqual({
      joined: false,
      project: {
        id: "proj-1",
        title: "KopiKita Redesign",
        has_passcode: true,
        review_due_at: null,
        archived_at: null,
        studio_name: "Studio",
        locale: "id",
      },
    });
    expect(h.fake.callsFor("pins")).toHaveLength(0);
  });

  it("not joined and no profile: studio_name null", async () => {
    h.fake.setHandler(routeDb({ projects: { data: project } }));
    expect((await (await get()).json()).project.studio_name).toBeNull();
  });

  it("joined: returns the full bundle", async () => {
    h.actor.mockResolvedValue({ role: "client", name: "Budi", guestId: "g1" });
    h.fake.setHandler(routeDb({ projects: { data: project } }));
    const body = await (await get()).json();
    expect(body.joined).toBe(true);
    expect(body.actor.name).toBe("Budi");
  });

  it("500 when Supabase is unreachable", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    h.fake.setHandler(() => {
      throw new Error("fetch failed");
    });
    expect((await get()).status).toBe(500);
  });
});

describe("/api/account", () => {
  it("GET 401 / profile", async () => {
    h.owner.mockResolvedValueOnce(null);
    expect((await accountGet()).status).toBe(401);
    expect(await (await accountGet()).json()).toEqual({
      id: "owner-1",
      email: OWNER.email,
      studio_name: "Studio Satu",
    });
  });

  it("GET 500 when the auth lookup throws", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    h.owner.mockRejectedValueOnce(new Error("x"));
    expect((await accountGet()).status).toBe(500);
  });

  it("PATCH: 401, length limit, trims, clears to null", async () => {
    h.fake.setHandler(routeDb({ "profiles:upsert": (s: QueryState) => ({ data: s.payload }) }));
    h.owner.mockResolvedValueOnce(null);
    expect((await accountPatch(req("/x", "PATCH", { studio_name: "A" }))).status).toBe(401);
    expect((await accountPatch(req("/x", "PATCH", { studio_name: "x".repeat(61) }))).status).toBe(
      400
    );
    expect(
      (await (await accountPatch(req("/x", "PATCH", { studio_name: "  Studio  " }))).json()).profile
    ).toEqual({ id: "owner-1", studio_name: "Studio" });
    expect(
      (await (await accountPatch(req("/x", "PATCH", { studio_name: "" }))).json()).profile
        .studio_name
    ).toBeNull();
    expect(
      (await (await accountPatch(req("/x", "PATCH", "{bad"))).json()).profile.studio_name
    ).toBeNull();
  });

  it("PATCH 500 on upsert error", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    h.fake.setHandler(routeDb({ "profiles:upsert": { data: null, error: { message: "x" } } }));
    expect((await accountPatch(req("/x", "PATCH", { studio_name: "A" }))).status).toBe(500);
  });

  describe("DELETE", () => {
    const del = (body?: unknown) => accountDelete(req("/x", "DELETE", body));

    it("401 when signed out", async () => {
      h.owner.mockResolvedValueOnce(null);
      expect((await del({ confirmEmail: OWNER.email })).status).toBe(401);
    });

    it.each([[undefined], [{ confirmEmail: "other@test" }], [{ confirmEmail: 5 }]])(
      "400 for %j",
      async (body) => {
        expect((await del(body)).status).toBe(400);
        expect(h.fake.authAdmin.deleteUser).not.toHaveBeenCalled();
      }
    );

    it("400 for an account without email (cannot confirm)", async () => {
      h.owner.mockResolvedValue({ ...OWNER, email: null });
      expect((await del({ confirmEmail: "" })).status).toBe(400);
    });

    it("matches the email case-insensitively and wipes projects, storage, profile and user", async () => {
      h.fake.setHandler(routeDb({ "projects:select": { data: [{ id: "a" }, { id: "b" }] } }));
      const res = await del({ confirmEmail: "  owner@studio.TEST " });
      expect(await res.json()).toEqual({ deleted: true });
      expect(h.fake.callsFor("design_frames").map((c) => c.filters.project_id)).toEqual(["a", "b"]);
      expect(h.fake.callsFor("projects", "delete")[0].filters).toEqual({ owner_id: "owner-1" });
      expect(h.fake.callsFor("profiles", "delete")[0].filters).toEqual({ id: "owner-1" });
      expect(h.fake.authAdmin.deleteUser).toHaveBeenCalledWith("owner-1");
    });

    it("500 when the auth user cannot be removed", async () => {
      vi.spyOn(console, "error").mockImplementation(() => undefined);
      h.fake.authAdmin.deleteUser.mockResolvedValueOnce({
        data: null,
        error: { message: "x" },
      } as never);
      expect((await del({ confirmEmail: OWNER.email })).status).toBe(500);
    });
  });
});

describe("GET /auth/callback", () => {
  const call = (qs: string) => authCallback(new Request(`https://signoff.test/auth/callback${qs}`));

  it("exchanges the code and goes to a safe next path", async () => {
    const res = await call("?code=abc&next=/projects/1");
    expect(h.exchange).toHaveBeenCalledWith("abc");
    expect(res.headers.get("location")).toBe("https://signoff.test/projects/1");
  });

  it("never redirects off-site", async () => {
    const res = await call("?code=abc&next=//evil.test");
    expect(res.headers.get("location")).toBe("https://signoff.test/dashboard");
  });

  it("sends an expired/used link back to login", async () => {
    h.exchange.mockResolvedValueOnce({ error: { message: "expired" } });
    expect((await call("?code=abc")).headers.get("location")).toBe(
      "https://signoff.test/login?error=link_expired"
    );
  });

  it("without a code (or without Supabase) just follows next", async () => {
    expect((await call("?next=/settings")).headers.get("location")).toBe(
      "https://signoff.test/settings"
    );
    expect(h.exchange).not.toHaveBeenCalled();
    h.serverClient = false;
    expect((await call("?code=abc")).headers.get("location")).toBe(
      "https://signoff.test/dashboard"
    );
  });
});
