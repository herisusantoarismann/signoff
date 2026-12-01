// @vitest-environment node
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createFakeAdmin,
  routeDb,
  type FakeAdmin,
  type DbResult,
  type QueryState,
} from "./helpers/fake-supabase";

const h = vi.hoisted(() => ({
  fake: null as unknown as FakeAdmin,
  actor: vi.fn(),
  broadcast: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminSupabaseClient: () => h.fake.client }));
vi.mock("@/lib/supabase/broadcast", () => ({
  broadcastReviewEvent: (...a: unknown[]) => h.broadcast(...a),
}));
vi.mock("@/lib/security/actor", () => ({ getReviewActor: () => h.actor() }));

import {
  PATCH as pinPatch,
  DELETE as pinDelete,
} from "@/app/api/review/[token]/pins/[pinId]/route";
import {
  PATCH as commentPatch,
  DELETE as commentDelete,
} from "@/app/api/review/[token]/comments/[commentId]/route";

const OWNER = { role: "owner", name: "Studio", ownerId: "owner-1" };
const GUEST = { role: "client", name: "Budi", guestId: "g-1" };
const OTHER_GUEST = { role: "client", name: "Sari", guestId: "g-2" };

const project = {
  id: "proj-1",
  owner_id: "owner-1",
  share_token: "tok",
  archived_at: null as string | null,
  passcode_hash: null,
};
const basePin = {
  id: "pin-1",
  project_id: "proj-1",
  frame_id: "f1",
  pin_number: 3,
  status: "open",
  category: "general",
  author_role: "client",
  author_session_id: "g-1",
  submitted_at: "2026-11-20T00:00:00Z" as string | null,
};
const baseComment = {
  id: "c-1",
  project_id: "proj-1",
  pin_id: "pin-1",
  body: "Logo kekecilan",
  author_role: "client",
  author_session_id: "g-1",
  deleted_at: null as string | null,
};

function seed(opts: {
  pin?: Partial<typeof basePin> | null;
  comment?: Partial<typeof baseComment> | null;
  version?: { status: string; label: string };
  archived?: boolean;
  updateError?: boolean;
}) {
  const pin = opts.pin === null ? null : { ...basePin, ...opts.pin };
  const comment = opts.comment === null ? null : { ...baseComment, ...opts.comment };
  h.fake.setHandler(
    routeDb({
      projects: {
        data: { ...project, archived_at: opts.archived ? "2026-11-21T00:00:00Z" : null },
      },
      "pins:select": { data: pin },
      "pins:update": (s: QueryState): DbResult =>
        opts.updateError
          ? { data: null, error: { message: "x" } }
          : { data: { ...pin, ...(s.payload as object) } },
      "pins:delete": opts.updateError ? { error: { message: "x" } } : { data: null },
      design_frames: { data: { version_id: "ver-1" } },
      design_versions: {
        data: { id: "ver-1", ...(opts.version ?? { status: "in_review", label: "v1" }) },
      },
      "pin_comments:select": (s: QueryState): DbResult =>
        s.terminal === "maybeSingle" ? { data: comment } : { data: comment ? [comment] : [] },
      "pin_comments:update": (s: QueryState): DbResult =>
        opts.updateError
          ? { data: null, error: { message: "x" } }
          : { data: { ...comment, ...(s.payload as object) } },
    })
  );
}

const req = (method: string, body?: unknown) =>
  new NextRequest("https://signoff.test/x", {
    method,
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });
const pinParams = { params: Promise.resolve({ token: "tok", pinId: "pin-1" }) };
const commentParams = { params: Promise.resolve({ token: "tok", commentId: "c-1" }) };
const patchPin = (body: unknown) => pinPatch(req("PATCH", body), pinParams);
const deletePin = () => pinDelete(req("DELETE"), pinParams);
const patchComment = (body: unknown) => commentPatch(req("PATCH", body), commentParams);
const deleteComment = () => commentDelete(req("DELETE"), commentParams);

beforeEach(() => {
  h.fake = createFakeAdmin();
  h.actor.mockReset().mockResolvedValue(GUEST);
  h.broadcast.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("context checks shared by pin and comment mutations", () => {
  it.each([
    ["pin PATCH", () => patchPin({ status: "open" })],
    ["pin DELETE", deletePin],
    ["comment PATCH", () => patchComment({ body: "x" })],
    ["comment DELETE", deleteComment],
  ])("%s: 404 unknown link, 401 without session, 404 unknown item", async (_n, call) => {
    h.fake.setHandler(routeDb({}));
    expect((await call()).status).toBe(404);

    seed({});
    h.actor.mockResolvedValueOnce(null);
    expect((await call()).status).toBe(401);

    seed({ pin: null, comment: null });
    expect((await call()).status).toBe(404);
  });

  it.each([
    ["pin PATCH", () => patchPin({ category: "copy" })],
    ["pin DELETE", deletePin],
    ["comment PATCH", () => patchComment({ body: "x" })],
    ["comment DELETE", deleteComment],
  ])("%s: 409 on an archived project or an approved version", async (_n, call) => {
    h.actor.mockResolvedValue(OWNER);
    seed({ archived: true, comment: { author_role: "owner" } });
    expect((await call()).status).toBe(409);
    seed({ version: { status: "approved", label: "v1" }, comment: { author_role: "owner" } });
    const res = await call();
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe("VERSION_APPROVED_LOCKED");
  });
});

describe("PATCH pin", () => {
  it.each([["{"], [[1]], ["null"], [{}]])("400 for %j", async (body) => {
    seed({});
    expect((await patchPin(body)).status).toBe(400);
  });

  it("400 for an unknown status or category", async () => {
    h.actor.mockResolvedValue(OWNER);
    seed({});
    expect((await patchPin({ status: "done" })).status).toBe(400);
    expect((await patchPin({ category: "urgent" })).status).toBe(400);
  });

  it("owner can move a pin through every status; resolved logs pin_resolved", async () => {
    h.actor.mockResolvedValue(OWNER);
    seed({});
    const res = await patchPin({ status: "resolved" });
    expect(res.status).toBe(200);
    expect((await res.json()).pin.comments).toHaveLength(1);
    expect(h.fake.callsFor("project_activity", "insert")[0].payload).toMatchObject({
      action_type: "pin_resolved",
      metadata: { pinNumber: 3, status: "resolved" },
    });
    expect(h.broadcast).toHaveBeenCalledWith(
      "tok",
      "pin_updated",
      expect.objectContaining({ pin: expect.any(Object) })
    );

    h.fake.calls.length = 0;
    await patchPin({ status: "in_progress" });
    expect(h.fake.callsFor("project_activity", "insert")[0].payload).toMatchObject({
      action_type: "pin_status_changed",
    });
  });

  it("the client who wrote a submitted pin may only reopen it", async () => {
    seed({ pin: { status: "resolved" } });
    expect((await patchPin({ status: "open" })).status).toBe(200);
    expect(h.fake.callsFor("pins", "update")[0].payload).toEqual({ status: "open" });

    seed({ pin: { status: "open" } });
    expect((await patchPin({ status: "resolved" })).status).toBe(403);
    expect((await patchPin({ status: "open" })).status).toBe(403); // already open: nothing to reopen

    seed({ pin: { status: "resolved", submitted_at: null } });
    expect((await patchPin({ status: "open" })).status).toBe(403); // drafts have no status workflow
  });

  it("another guest cannot touch status or category", async () => {
    h.actor.mockResolvedValue(OTHER_GUEST);
    seed({ pin: { status: "resolved" } });
    expect((await patchPin({ status: "open" })).status).toBe(403);
    expect((await patchPin({ category: "copy" })).status).toBe(403);
    expect(h.fake.callsFor("pins", "update")).toHaveLength(0);
  });

  it("a guest without a session id is never treated as the author", async () => {
    h.actor.mockResolvedValue({ role: "client", name: "X" });
    seed({ pin: { author_session_id: null as unknown as string } });
    expect((await patchPin({ category: "copy" })).status).toBe(403);
  });

  it("category change on a submitted pin broadcasts without an activity entry", async () => {
    seed({});
    expect((await patchPin({ category: "copy" })).status).toBe(200);
    expect(h.fake.callsFor("project_activity")).toHaveLength(0);
    expect(h.broadcast).toHaveBeenCalledTimes(1);
  });

  it("changes on a draft stay private (no broadcast, no activity)", async () => {
    seed({ pin: { submitted_at: null } });
    expect((await patchPin({ category: "bug" })).status).toBe(200);
    expect(h.broadcast).not.toHaveBeenCalled();
    expect(h.fake.callsFor("project_activity")).toHaveLength(0);
  });

  it("500 when the update fails", async () => {
    h.actor.mockResolvedValue(OWNER);
    seed({ updateError: true });
    expect((await patchPin({ status: "resolved" })).status).toBe(500);
  });
});

describe("DELETE pin", () => {
  it("a guest can delete their own draft, silently", async () => {
    seed({ pin: { submitted_at: null } });
    expect(await (await deletePin()).json()).toEqual({ deleted: true, pinId: "pin-1" });
    expect(h.broadcast).not.toHaveBeenCalled();
  });

  it("a guest cannot delete a submitted pin, or another guest's draft", async () => {
    seed({});
    expect((await deletePin()).status).toBe(403);
    h.actor.mockResolvedValue(OTHER_GUEST);
    seed({ pin: { submitted_at: null } });
    expect((await deletePin()).status).toBe(403);
    expect(h.fake.callsFor("pins", "delete")).toHaveLength(0);
  });

  it("the owner deleting a submitted pin keeps an audit trail with the first comment", async () => {
    h.actor.mockResolvedValue(OWNER);
    seed({});
    expect((await deletePin()).status).toBe(200);
    expect(h.fake.callsFor("project_activity", "insert")[0].payload).toMatchObject({
      action_type: "pin_deleted",
      metadata: { pinNumber: 3, firstComment: "Logo kekecilan" },
    });
    expect(h.broadcast).toHaveBeenCalledWith("tok", "pin_deleted", { pinId: "pin-1" });
  });

  it("audit trail copes with a pin that has no comments", async () => {
    h.actor.mockResolvedValue(OWNER);
    seed({ comment: null });
    await deletePin();
    expect(h.fake.callsFor("project_activity", "insert")[0].payload).toMatchObject({
      metadata: { firstComment: "" },
    });
  });

  it("500 when the delete fails", async () => {
    h.actor.mockResolvedValue(OWNER);
    seed({ updateError: true });
    expect((await deletePin()).status).toBe(500);
  });
});

describe("PATCH comment", () => {
  it("the author edits: trimmed body, edited_at set, broadcast for submitted pins", async () => {
    seed({});
    const res = await patchComment({ body: "  Logonya diperbesar  " });
    expect(res.status).toBe(200);
    const payload = h.fake.callsFor("pin_comments", "update")[0].payload as Record<string, string>;
    expect(payload.body).toBe("Logonya diperbesar");
    expect(payload.edited_at).toBeTruthy();
    expect(h.broadcast).toHaveBeenCalledWith("tok", "comment_updated", expect.any(Object));
  });

  it("no broadcast when the pin is still a draft", async () => {
    h.fake.setHandler(
      routeDb({
        projects: { data: project },
        "pins:select": { data: { frame_id: "f1", submitted_at: null } },
        design_frames: { data: { version_id: "ver-1" } },
        design_versions: { data: { status: "in_review", label: "v1" } },
        "pin_comments:select": { data: baseComment },
        "pin_comments:update": { data: baseComment },
      })
    );
    expect((await patchComment({ body: "x" })).status).toBe(200);
    expect(h.broadcast).not.toHaveBeenCalled();
  });

  it("403 for someone else's comment, including the owner on a client comment", async () => {
    h.actor.mockResolvedValue(OTHER_GUEST);
    seed({});
    expect((await patchComment({ body: "x" })).status).toBe(403);
    h.actor.mockResolvedValue(OWNER);
    expect((await patchComment({ body: "x" })).status).toBe(403);
  });

  it("the owner edits their own comment", async () => {
    h.actor.mockResolvedValue(OWNER);
    seed({ comment: { author_role: "owner", author_session_id: null as unknown as string } });
    expect((await patchComment({ body: "Siap" })).status).toBe(200);
  });

  it.each([
    ["{"],
    [[1]],
    [{ body: "" }],
    [{ body: "   " }],
    [{ body: 5 }],
    [{ body: "x".repeat(5001) }],
  ])("400 for %j", async (body) => {
    seed({});
    expect((await patchComment(body)).status).toBe(400);
    expect(h.fake.callsFor("pin_comments", "update")).toHaveLength(0);
  });

  it("409 when the comment was already deleted", async () => {
    seed({ comment: { deleted_at: "2026-11-22T00:00:00Z" } });
    expect((await patchComment({ body: "x" })).status).toBe(409);
  });

  it("500 when the update fails", async () => {
    seed({ updateError: true });
    expect((await patchComment({ body: "x" })).status).toBe(500);
  });
});

describe("DELETE comment", () => {
  it("soft-deletes: empties the body, keeps the row, logs and broadcasts", async () => {
    seed({});
    const res = await deleteComment();
    expect(res.status).toBe(200);
    const payload = h.fake.callsFor("pin_comments", "update")[0].payload as Record<string, string>;
    expect(payload.body).toBe("");
    expect(payload.deleted_at).toBeTruthy();
    expect(h.fake.callsFor("pin_comments", "delete")).toHaveLength(0);
    expect(h.fake.callsFor("project_activity", "insert")[0].payload).toMatchObject({
      action_type: "comment_deleted",
      metadata: { commentId: "c-1" },
    });
  });

  it("403 for someone else's comment", async () => {
    h.actor.mockResolvedValue(OTHER_GUEST);
    seed({});
    expect((await deleteComment()).status).toBe(403);
  });

  it("500 when the update fails", async () => {
    seed({ updateError: true });
    expect((await deleteComment()).status).toBe(500);
  });
});
