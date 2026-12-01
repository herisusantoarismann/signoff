// @vitest-environment node
import { NextRequest } from "next/server";
import type * as HttpModule from "@/lib/supabase/http";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanCommentBody,
  MAX_COMMENT_LENGTH,
  MAX_GUEST_WRITES_PER_MINUTE,
  sanitizeClientMeta,
} from "@/lib/security/input-limits";

const mocks = vi.hoisted(() => ({
  getAuthenticatedOwner: vi.fn(),
  getReviewActor: vi.fn(),
  broadcastReviewEvent: vi.fn(),
  deleteProjectStoragePrefix: vi.fn(),
  authDeleteUser: vi.fn(),
  dbHandler: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/broadcast", () => ({
  broadcastReviewEvent: (...args: unknown[]) => mocks.broadcastReviewEvent(...args),
}));
vi.mock("@/lib/security/actor", () => ({
  getRequestIp: () => "203.0.113.10",
  getAuthenticatedOwner: (...args: unknown[]) => mocks.getAuthenticatedOwner(...args),
  getReviewActor: (...args: unknown[]) => mocks.getReviewActor(...args),
}));
vi.mock("@/lib/supabase/http", async () => {
  const actual = await vi.importActual<typeof HttpModule>("@/lib/supabase/http");
  return {
    ...actual,
    deleteProjectStoragePrefix: (...args: unknown[]) => mocks.deleteProjectStoragePrefix(...args),
  };
});
vi.mock("@/lib/supabase/admin", () => ({
  createAdminSupabaseClient: () => ({
    auth: { admin: { deleteUser: mocks.authDeleteUser } },
    from: (table: string) => {
      const state: {
        table: string;
        op: string;
        payload?: unknown;
        filters: Record<string, unknown>;
        head?: boolean;
      } = { table, op: "select", filters: {} };
      const chain: Record<string, unknown> = {
        select: (_cols?: string, opts?: { head?: boolean }) => {
          if (opts?.head) state.head = true;
          return chain;
        },
        insert: (p: unknown) => ((state.op = "insert"), (state.payload = p), chain),
        update: (p: unknown) => ((state.op = "update"), (state.payload = p), chain),
        upsert: (p: unknown) => ((state.op = "upsert"), (state.payload = p), chain),
        delete: () => ((state.op = "delete"), chain),
        eq: (k: string, v: unknown) => ((state.filters[k] = v), chain),
        gte: () => chain,
        order: () => chain,
        maybeSingle: async () => mocks.dbHandler(state, "maybeSingle"),
        single: async () => mocks.dbHandler(state, "single"),
        then: (res: (v: unknown) => void, rej: (e: unknown) => void) =>
          Promise.resolve(mocks.dbHandler(state, "many")).then(
            (resolvePayload) => res(resolvePayload),
            rej
          ),
      };
      return chain;
    },
  }),
}));

import { assertGuestNotFlooding } from "@/lib/security/input-limits";
import { POST as commentPost } from "@/app/api/review/[token]/pins/[pinId]/comments/route";
import { POST as recordApprovalPost } from "@/app/api/projects/[id]/versions/[versionId]/record-approval/route";
import { PATCH as versionPatch } from "@/app/api/projects/[id]/versions/[versionId]/route";
import { DELETE as accountDelete } from "@/app/api/account/route";

function jsonReq(url: string, method: string, body: unknown): NextRequest {
  return new NextRequest(url, {
    method,
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

const activeProject = {
  id: "proj-1",
  owner_id: "owner-1",
  title: "Landing KopiKita",
  share_token: "tok-1",
  archived_at: null,
};

const latestInReview = {
  id: "ver-2",
  project_id: "proj-1",
  version_number: 2,
  label: "v2",
  status: "in_review",
};

describe("Input Limits, Account Deletion, Version Mutations & Reply Edge Cases", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.dbHandler.mockReset();
    mocks.broadcastReviewEvent.mockResolvedValue(undefined);
    mocks.deleteProjectStoragePrefix.mockResolvedValue(undefined);
    mocks.authDeleteUser.mockResolvedValue({ error: null });
  });

  it("validates comment body boundaries (empty, exact max, over max) and sanitizes clientMeta", () => {
    expect(() => cleanCommentBody("")).toThrowError(/kosong/i);
    expect(() => cleanCommentBody("   \n\t  ")).toThrowError(/kosong/i);
    expect(() => cleanCommentBody(123)).toThrowError(/kosong/i);

    const exact = "a".repeat(MAX_COMMENT_LENGTH);
    expect(cleanCommentBody(`  ${exact}  `)).toBe(exact);
    expect(() => cleanCommentBody("a".repeat(MAX_COMMENT_LENGTH + 1))).toThrowError(/maksimal/i);

    expect(sanitizeClientMeta(null)).toBeNull();
    expect(sanitizeClientMeta(["390x844"])).toBeNull();
    expect(sanitizeClientMeta({ viewport: "  ", userAgentShort: "" })).toBeNull();
    expect(
      sanitizeClientMeta({
        viewport: "x".repeat(60),
        userAgentShort: "y".repeat(120),
        extraEvilField: "<script>",
      })
    ).toEqual({
      viewport: "x".repeat(40),
      userAgentShort: "y".repeat(80),
    });
  });

  it("enforces guest flood rate limit at MAX_GUEST_WRITES_PER_MINUTE", async () => {
    mocks.dbHandler
      .mockResolvedValueOnce({ count: 10 })
      .mockResolvedValueOnce({ count: MAX_GUEST_WRITES_PER_MINUTE - 11 });
    await expect(assertGuestNotFlooding("proj-1", "g-1")).resolves.toBeUndefined();

    mocks.dbHandler
      .mockResolvedValueOnce({ count: 12 })
      .mockResolvedValueOnce({ count: MAX_GUEST_WRITES_PER_MINUTE - 12 });
    await expect(assertGuestNotFlooding("proj-1", "g-1")).rejects.toMatchObject({ status: 429 });
  });

  it("POST /pins/[pinId]/comments blocks malformed, over-long, draft pins (409), approved (409), flood (429), and succeeds (201)", async () => {
    mocks.getReviewActor.mockResolvedValue({ role: "client", name: "Budi", guestId: "guest-1" });

    // Malformed JSON (400)
    mocks.dbHandler.mockResolvedValueOnce({ data: activeProject });
    const badJson = await commentPost(jsonReq("http://x/c", "POST", "{bad"), {
      params: Promise.resolve({ token: "tok-1", pinId: "pin-1" }),
    });
    expect(badJson.status).toBe(400);

    // Over-long body (400)
    mocks.dbHandler.mockResolvedValueOnce({ data: activeProject });
    const tooLong = await commentPost(
      jsonReq("http://x/c", "POST", { body: "x".repeat(MAX_COMMENT_LENGTH + 1) }),
      { params: Promise.resolve({ token: "tok-1", pinId: "pin-1" }) }
    );
    expect(tooLong.status).toBe(400);

    // Guest flood (429)
    mocks.dbHandler
      .mockResolvedValueOnce({ data: activeProject })
      .mockResolvedValueOnce({ count: 15 })
      .mockResolvedValueOnce({ count: 5 });
    const flooded = await commentPost(jsonReq("http://x/c", "POST", { body: "Ok" }), {
      params: Promise.resolve({ token: "tok-1", pinId: "pin-1" }),
    });
    expect(flooded.status).toBe(429);

    // Draft pin reply rejected (409)
    mocks.dbHandler
      .mockResolvedValueOnce({ data: activeProject })
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({
        data: { id: "pin-1", project_id: "proj-1", frame_id: "frm-1", submitted_at: null },
      });
    const draftRes = await commentPost(jsonReq("http://x/c", "POST", { body: "Balas" }), {
      params: Promise.resolve({ token: "tok-1", pinId: "pin-1" }),
    });
    expect(draftRes.status).toBe(409);

    // Approved version reply rejected (409)
    mocks.dbHandler
      .mockResolvedValueOnce({ data: activeProject })
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({
        data: {
          id: "pin-1",
          project_id: "proj-1",
          frame_id: "frm-1",
          submitted_at: "2026-11-30T00:00:00Z",
        },
      })
      .mockResolvedValueOnce({ data: { version_id: "ver-2" } })
      .mockResolvedValueOnce({ data: { ...latestInReview, status: "approved" } });
    const approvedRes = await commentPost(jsonReq("http://x/c", "POST", { body: "Balas" }), {
      params: Promise.resolve({ token: "tok-1", pinId: "pin-1" }),
    });
    expect(approvedRes.status).toBe(409);

    // Positive reply (201 + broadcast)
    mocks.dbHandler
      .mockResolvedValueOnce({ data: activeProject })
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({
        data: {
          id: "pin-1",
          project_id: "proj-1",
          frame_id: "frm-1",
          pin_number: 3,
          submitted_at: "2026-11-30T00:00:00Z",
        },
      })
      .mockResolvedValueOnce({ data: { version_id: "ver-2" } })
      .mockResolvedValueOnce({ data: latestInReview })
      .mockResolvedValueOnce({ data: { id: "com-9", body: "Siap!" }, error: null })
      .mockResolvedValueOnce({ data: null, error: null });
    const okRes = await commentPost(jsonReq("http://x/c", "POST", { body: "  Siap!  " }), {
      params: Promise.resolve({ token: "tok-1", pinId: "pin-1" }),
    });
    expect(okRes.status).toBe(201);
    expect(mocks.broadcastReviewEvent).toHaveBeenCalledWith(
      "tok-1",
      "comment_created",
      expect.any(Object)
    );
  });

  it("POST /record-approval enforces owner lock rules, atomic race conflict (409), and formats external sources", async () => {
    mocks.getAuthenticatedOwner.mockResolvedValue({
      id: "owner-1",
      email: "d@studio.id",
      studioName: "KopiStudio",
    });

    // Missing clientName (400)
    mocks.dbHandler
      .mockResolvedValueOnce({ data: activeProject })
      .mockResolvedValueOnce({ data: [latestInReview] });
    const badName = await recordApprovalPost(
      jsonReq("http://x/ra", "POST", { clientName: "  ", source: "whatsapp" }),
      { params: Promise.resolve({ id: "proj-1", versionId: "ver-2" }) }
    );
    expect(badName.status).toBe(400);

    // Archived project (409)
    mocks.dbHandler
      .mockResolvedValueOnce({ data: { ...activeProject, archived_at: "2026-11-29T00:00:00Z" } })
      .mockResolvedValueOnce({ data: [latestInReview] });
    const archRes = await recordApprovalPost(
      jsonReq("http://x/ra", "POST", { clientName: "Budi", source: "email" }),
      { params: Promise.resolve({ id: "proj-1", versionId: "ver-2" }) }
    );
    expect(archRes.status).toBe(409);

    // Atomic guard race condition: update returns null (409)
    mocks.dbHandler
      .mockResolvedValueOnce({ data: activeProject })
      .mockResolvedValueOnce({ data: [latestInReview] })
      .mockResolvedValueOnce({ data: null, error: null });
    const raceRes = await recordApprovalPost(
      jsonReq("http://x/ra", "POST", { clientName: "Budi", source: "meeting" }),
      { params: Promise.resolve({ id: "proj-1", versionId: "ver-2" }) }
    );
    expect(raceRes.status).toBe(409);

    // Positive with unknown source falling back to "whatsapp"
    mocks.dbHandler
      .mockResolvedValueOnce({ data: activeProject })
      .mockResolvedValueOnce({ data: [latestInReview] })
      .mockResolvedValueOnce({
        data: { ...latestInReview, status: "approved", approval_source: "whatsapp" },
        error: null,
      })
      .mockResolvedValueOnce({ data: null, error: null });
    const okRes = await recordApprovalPost(
      jsonReq("http://x/ra", "POST", {
        clientName: "Bu Sari",
        source: "telegram",
        note: "ACC via chat",
      }),
      { params: Promise.resolve({ id: "proj-1", versionId: "ver-2" }) }
    );
    expect(okRes.status).toBe(200);
    expect(mocks.broadcastReviewEvent).toHaveBeenCalledWith(
      "tok-1",
      "version_approved",
      expect.any(Object)
    );
  });

  it("PATCH /versions/[versionId] blocks archived/approved/invalid payloads and updates status + notes cleanly", async () => {
    mocks.getAuthenticatedOwner.mockResolvedValue({
      id: "owner-1",
      email: "d@studio.id",
      studioName: "Studio",
    });

    // Archived project (409)
    mocks.dbHandler.mockResolvedValueOnce({
      data: { ...activeProject, archived_at: "2026-11-30T00:00:00Z" },
    });
    const archRes = await versionPatch(
      jsonReq("http://x/v", "PATCH", { status: "changes_requested" }),
      {
        params: Promise.resolve({ id: "proj-1", versionId: "ver-2" }),
      }
    );
    expect(archRes.status).toBe(409);

    // Malformed JSON (400)
    mocks.dbHandler.mockResolvedValueOnce({ data: activeProject });
    const badJson = await versionPatch(jsonReq("http://x/v", "PATCH", "{oops"), {
      params: Promise.resolve({ id: "proj-1", versionId: "ver-2" }),
    });
    expect(badJson.status).toBe(400);

    // Invalid status enum (400)
    mocks.dbHandler.mockResolvedValueOnce({ data: activeProject });
    const badStatus = await versionPatch(jsonReq("http://x/v", "PATCH", { status: "approved" }), {
      params: Promise.resolve({ id: "proj-1", versionId: "ver-2" }),
    });
    expect(badStatus.status).toBe(400);

    // Empty body (400)
    mocks.dbHandler.mockResolvedValueOnce({ data: activeProject });
    const emptyBody = await versionPatch(jsonReq("http://x/v", "PATCH", {}), {
      params: Promise.resolve({ id: "proj-1", versionId: "ver-2" }),
    });
    expect(emptyBody.status).toBe(400);

    // Approved version (409)
    mocks.dbHandler
      .mockResolvedValueOnce({ data: activeProject })
      .mockResolvedValueOnce({ data: { ...latestInReview, status: "approved" } });
    const lockedRes = await versionPatch(jsonReq("http://x/v", "PATCH", { notes: "Edit" }), {
      params: Promise.resolve({ id: "proj-1", versionId: "ver-2" }),
    });
    expect(lockedRes.status).toBe(409);

    // Positive changes_requested logs activity
    mocks.dbHandler
      .mockResolvedValueOnce({ data: activeProject })
      .mockResolvedValueOnce({ data: latestInReview })
      .mockResolvedValueOnce({
        data: { ...latestInReview, status: "changes_requested" },
        error: null,
      })
      .mockResolvedValueOnce({ data: null, error: null });
    const okRes = await versionPatch(
      jsonReq("http://x/v", "PATCH", { status: "changes_requested", notes: " Update header " }),
      { params: Promise.resolve({ id: "proj-1", versionId: "ver-2" }) }
    );
    expect(okRes.status).toBe(200);
    const actInsert = mocks.dbHandler.mock.calls.find(
      ([s]) => s.table === "project_activity" && s.op === "insert"
    );
    expect(actInsert?.[0].payload).toMatchObject({ action_type: "changes_requested" });
  });

  it("DELETE /api/account validates confirmEmail and removes storage + DB + Auth user", async () => {
    mocks.getAuthenticatedOwner.mockResolvedValueOnce(null);
    const unauth = await accountDelete(
      jsonReq("http://x/acc", "DELETE", { confirmEmail: "a@b.c" })
    );
    expect(unauth.status).toBe(401);

    mocks.getAuthenticatedOwner.mockResolvedValue({
      id: "owner-1",
      email: "Raka@Studio.id",
      studioName: "Studio",
    });
    const mismatch = await accountDelete(
      jsonReq("http://x/acc", "DELETE", { confirmEmail: "wrong@studio.id" })
    );
    expect(mismatch.status).toBe(400);

    mocks.dbHandler
      .mockResolvedValueOnce({ data: [{ id: "proj-1" }, { id: "proj-2" }] })
      .mockResolvedValueOnce({ error: null })
      .mockResolvedValueOnce({ error: null });
    const ok = await accountDelete(
      jsonReq("http://x/acc", "DELETE", { confirmEmail: " raka@studio.id " })
    );
    expect(ok.status).toBe(200);
    expect(mocks.deleteProjectStoragePrefix).toHaveBeenCalledTimes(2);
    expect(mocks.deleteProjectStoragePrefix).toHaveBeenCalledWith("proj-1");
    expect(mocks.deleteProjectStoragePrefix).toHaveBeenCalledWith("proj-2");
    expect(mocks.authDeleteUser).toHaveBeenCalledWith("owner-1");
  });
});
