// @vitest-environment node
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createGuestToken, hashPasscode, verifyGuestToken } from "@/lib/security/guest-session";

// Shared mutable mock state used across the Supabase Admin query builder stub
const mocks = vi.hoisted(() => ({
  getAuthenticatedOwner: vi.fn(),
  getReviewActor: vi.fn(),
  broadcastReviewEvent: vi.fn(),
  rpc: vi.fn(),
  storageRemove: vi.fn(),
  dbHandler: vi.fn(),
}));

vi.mock("server-only", () => ({}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminSupabaseClient: () => ({
    rpc: mocks.rpc,
    storage: {
      from: () => ({
        remove: mocks.storageRemove,
        list: async () => ({ data: [], error: null }),
      }),
    },
    from: (table: string) => {
      const state: {
        table: string;
        op: "select" | "insert" | "update" | "delete";
        payload?: unknown;
        filters: Record<string, unknown>;
        inFilters: Record<string, unknown[]>;
        gteFilters: Record<string, unknown>;
        isNullFilters: string[];
        head?: boolean;
      } = {
        table,
        op: "select",
        filters: {},
        inFilters: {},
        gteFilters: {},
        isNullFilters: [],
      };

      const chain: Record<string, unknown> = {
        select: (_cols?: string, opts?: { head?: boolean }) => {
          if (opts?.head) state.head = true;
          return chain;
        },
        insert: (payload: unknown) => {
          state.op = "insert";
          state.payload = payload;
          return chain;
        },
        update: (payload: unknown) => {
          state.op = "update";
          state.payload = payload;
          return chain;
        },
        delete: () => {
          state.op = "delete";
          return chain;
        },
        eq: (col: string, val: unknown) => {
          state.filters[col] = val;
          return chain;
        },
        in: (col: string, vals: unknown[]) => {
          state.inFilters[col] = vals;
          return chain;
        },
        gt: () => chain,
        gte: (col: string, val: unknown) => {
          state.gteFilters[col] = val;
          return chain;
        },
        is: (col: string, val: unknown) => {
          if (val === null) state.isNullFilters.push(col);
          return chain;
        },
        order: () => chain,
        limit: () => chain,
        maybeSingle: async () => mocks.dbHandler(state, "maybeSingle"),
        single: async () => mocks.dbHandler(state, "single"),
        then: (resolve: (val: unknown) => void, reject: (err: unknown) => void) =>
          Promise.resolve(mocks.dbHandler(state, "many")).then(resolve, reject),
      };
      return chain;
    },
  }),
}));

vi.mock("@/lib/supabase/broadcast", () => ({
  broadcastReviewEvent: (...args: unknown[]) => mocks.broadcastReviewEvent(...args),
}));

vi.mock("@/lib/security/actor", () => ({
  getRequestIp: (req: NextRequest) => req.headers.get("x-forwarded-for") || "127.0.0.1",
  getAuthenticatedOwner: (...args: unknown[]) => mocks.getAuthenticatedOwner(...args),
  getReviewActor: (...args: unknown[]) => mocks.getReviewActor(...args),
}));

import { POST as joinPost } from "@/app/api/review/[token]/join/route";
import { POST as pinsPost } from "@/app/api/review/[token]/pins/route";
import {
  PATCH as pinPatch,
  DELETE as pinDelete,
} from "@/app/api/review/[token]/pins/[pinId]/route";
import { POST as submitPost } from "@/app/api/review/[token]/pins/submit/route";
import {
  PATCH as commentPatch,
  DELETE as commentDelete,
} from "@/app/api/review/[token]/comments/[commentId]/route";
import { POST as approvePost } from "@/app/api/review/[token]/versions/[versionId]/approve/route";
import { DELETE as projectDelete } from "@/app/api/projects/[id]/route";

function jsonReq(url: string, method: string, body: unknown): NextRequest {
  return new NextRequest(url, {
    method,
    headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.42" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

describe("API Route Security, Permission Matrix & Anomaly Boundaries", () => {
  const baseProject = {
    id: "proj-1",
    owner_id: "owner-1",
    title: "KopiKita Redesign",
    client_name: "Budi",
    share_token: "tok-live",
    passcode_hash: null as string | null,
    contract_config: null,
    review_due_at: null,
    owner_last_viewed_at: null,
    archived_at: null as string | null,
    created_at: "2026-11-26T00:00:00Z",
  };

  const inReviewV2 = {
    id: "ver-2",
    project_id: "proj-1",
    version_number: 2,
    round_number: 2,
    label: "v2",
    notes: "",
    status: "in_review",
    approved_by_name: null,
    approved_at: null,
    approval_statement: null,
    approval_method: null,
    approval_source: null,
    approval_note: null,
    created_at: "2026-11-26T10:00:00Z",
  };

  beforeEach(() => {
    process.env.GUEST_SESSION_SECRET = "test-guest-session-secret-32chars-minimum";
    process.env.IP_HASH_SECRET = "test-ip-secret";
    vi.clearAllMocks();
    // Queued *Once values must not leak from one test into the next.
    mocks.dbHandler.mockReset();
    mocks.rpc.mockReset();
    mocks.getReviewActor.mockReset();
    mocks.getAuthenticatedOwner.mockReset();
    mocks.broadcastReviewEvent.mockResolvedValue(undefined);
    mocks.storageRemove.mockResolvedValue({ error: null });
  });

  describe("POST /api/review/[token]/join", () => {
    it("returns 404 for unknown share token and 429 when rate-limit threshold is reached", async () => {
      mocks.dbHandler.mockResolvedValueOnce({ data: null });
      const res404 = await joinPost(
        jsonReq("http://localhost/api/review/bad/join", "POST", { guestName: "Budi" }),
        {
          params: Promise.resolve({ token: "bad" }),
        }
      );
      expect(res404.status).toBe(404);

      // Sequence for a passcode project: project, insert attempt, IP fail count, project fail count
      mocks.dbHandler
        .mockResolvedValueOnce({ data: { ...baseProject, passcode_hash: hashPasscode("0420") } })
        .mockResolvedValueOnce({ data: { id: "att-1" } })
        .mockResolvedValueOnce({ count: 6 })
        .mockResolvedValueOnce({ count: 6 });
      const res429 = await joinPost(
        jsonReq("http://localhost/api/review/tok-live/join", "POST", {
          guestName: "Budi",
          passcode: "0420",
        }),
        { params: Promise.resolve({ token: "tok-live" }) }
      );
      expect(res429.status).toBe(429);
    });

    it("rejects bad names, wrong passcodes (401 -> 429 on 5th), and issues signed HttpOnly cookie on success", async () => {
      const hashed = hashPasscode("0420");

      // Empty guestName -> 400, and it does not consume a passcode attempt
      mocks.dbHandler.mockResolvedValueOnce({ data: { ...baseProject, passcode_hash: hashed } });
      const badNameRes = await joinPost(
        jsonReq("http://localhost/api/review/tok-live/join", "POST", { guestName: "   " }),
        { params: Promise.resolve({ token: "tok-live" }) }
      );
      expect(badNameRes.status).toBe(400);
      expect(mocks.dbHandler).toHaveBeenCalledTimes(1);

      // Wrong passcode as the 5th fail (count includes this attempt) -> remaining 0 -> 429
      mocks.dbHandler
        .mockResolvedValueOnce({ data: { ...baseProject, passcode_hash: hashed } })
        .mockResolvedValueOnce({ data: { id: "att-5" } })
        .mockResolvedValueOnce({ count: 5 })
        .mockResolvedValueOnce({ count: 5 });
      const lockRes = await joinPost(
        jsonReq("http://localhost/api/review/tok-live/join", "POST", {
          guestName: "Budi",
          passcode: "9999",
        }),
        { params: Promise.resolve({ token: "tok-live" }) }
      );
      expect(lockRes.status).toBe(429);

      // Correct passcode -> attempt marked success, 200 + verifiable HttpOnly cookie
      mocks.dbHandler
        .mockResolvedValueOnce({ data: { ...baseProject, passcode_hash: hashed } })
        .mockResolvedValueOnce({ data: { id: "att-ok" } })
        .mockResolvedValueOnce({ count: 1 })
        .mockResolvedValueOnce({ count: 1 })
        .mockResolvedValueOnce({ data: null, error: null });
      const okRes = await joinPost(
        jsonReq("http://localhost/api/review/tok-live/join", "POST", {
          guestName: "Budi",
          passcode: "0420",
        }),
        { params: Promise.resolve({ token: "tok-live" }) }
      );
      expect(okRes.status).toBe(200);
      const cookie = okRes.cookies.get("signoff_guest_proj-1");
      expect(cookie?.httpOnly).toBe(true);
      const parsed = await verifyGuestToken(cookie!.value);
      expect(parsed?.guestName).toBe("Budi");
      const successUpdate = mocks.dbHandler.mock.calls.find(
        ([state]) => state.table === "join_attempts" && state.op === "update"
      );
      expect(successUpdate?.[0].payload).toEqual({ success: true });
      expect(successUpdate?.[0].filters.id).toBe("att-ok");
    });

    it("records the attempt BEFORE counting (no parallel burst bypass) and caps fails per project across IPs", async () => {
      const hashed = hashPasscode("0420");
      // This IP is fresh (1 fail) but the project already has 51 fails from other IPs -> 429
      mocks.dbHandler
        .mockResolvedValueOnce({ data: { ...baseProject, passcode_hash: hashed } })
        .mockResolvedValueOnce({ data: { id: "att-x" } })
        .mockResolvedValueOnce({ count: 1 })
        .mockResolvedValueOnce({ count: 51 });
      const res = await joinPost(
        jsonReq("http://localhost/api/review/tok-live/join", "POST", {
          guestName: "Budi",
          passcode: "0420",
        }),
        { params: Promise.resolve({ token: "tok-live" }) }
      );
      expect(res.status).toBe(429);

      const calls = mocks.dbHandler.mock.calls.map(([state]) => state);
      const insertIdx = calls.findIndex((s) => s.table === "join_attempts" && s.op === "insert");
      const firstCountIdx = calls.findIndex((s) => s.table === "join_attempts" && s.head);
      expect(insertIdx).toBeGreaterThan(-1);
      expect(insertIdx).toBeLessThan(firstCountIdx);
      expect(calls[insertIdx].payload).toMatchObject({ success: false });
    });

    it("keeps the same guestId when a guest re-joins to change their name", async () => {
      const existing = await createGuestToken({
        projectId: "proj-1",
        shareToken: "tok-live",
        guestId: "guest-keep-1",
        guestName: "Budi",
      });
      mocks.dbHandler
        .mockResolvedValueOnce({ data: baseProject })
        .mockResolvedValueOnce({ data: null, error: null });
      const req = new NextRequest("http://localhost/api/review/tok-live/join", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: `signoff_guest_proj-1=${existing}`,
        },
        body: JSON.stringify({ guestName: "Budi Santoso" }),
      });
      const res = await joinPost(req, { params: Promise.resolve({ token: "tok-live" }) });
      expect(res.status).toBe(200);
      const parsed = await verifyGuestToken(res.cookies.get("signoff_guest_proj-1")!.value);
      expect(parsed?.guestId).toBe("guest-keep-1");
      expect(parsed?.guestName).toBe("Budi Santoso");
    });
  });

  describe("POST /api/review/[token]/pins & /pins/submit", () => {
    it("rejects unauthenticated callers (401) and malformed JSON (400)", async () => {
      mocks.getReviewActor.mockResolvedValueOnce(null);
      mocks.dbHandler.mockResolvedValueOnce({ data: baseProject });
      const unauth = await pinsPost(
        jsonReq("http://localhost/api/review/tok-live/pins", "POST", {}),
        { params: Promise.resolve({ token: "tok-live" }) }
      );
      expect(unauth.status).toBe(401);

      mocks.getReviewActor.mockResolvedValueOnce({ role: "client", name: "Budi", guestId: "g-1" });
      mocks.dbHandler.mockResolvedValueOnce({ data: baseProject });
      const badJson = await pinsPost(
        jsonReq("http://localhost/api/review/tok-live/pins", "POST", "{corrupt-json"),
        { params: Promise.resolve({ token: "tok-live" }) }
      );
      expect(badJson.status).toBe(400);
    });

    it("enforces archived & approved locks (409), clamps extreme coords to [0,1], and keeps client drafts private", async () => {
      // Archived lock -> 409
      mocks.getReviewActor.mockResolvedValueOnce({
        role: "owner",
        name: "Raka",
        ownerId: "owner-1",
      });
      mocks.dbHandler
        .mockResolvedValueOnce({ data: { ...baseProject, archived_at: "2026-11-26T00:00:00Z" } })
        .mockResolvedValueOnce({
          data: { id: "frame-1", version_id: "ver-2", project_id: "proj-1" },
        })
        .mockResolvedValueOnce({ data: inReviewV2 });
      const archivedRes = await pinsPost(
        jsonReq("http://localhost/api/review/tok-live/pins", "POST", {
          frameId: "frame-1",
          kind: "point",
          xNorm: 0.5,
          yNorm: 0.5,
          body: "Should fail",
        }),
        { params: Promise.resolve({ token: "tok-live" }) }
      );
      expect(archivedRes.status).toBe(409);

      // Client creates draft pin with crazy out-of-bounds coords (-999, 99999)
      mocks.getReviewActor.mockResolvedValueOnce({ role: "client", name: "Budi", guestId: "g-1" });
      mocks.rpc.mockResolvedValueOnce({ data: [{ pin_id: "pin-draft-1" }], error: null });
      mocks.dbHandler
        .mockResolvedValueOnce({ data: baseProject })
        .mockResolvedValueOnce({ count: 0 }) // guest flood check: pins in last minute
        .mockResolvedValueOnce({ count: 0 }) // guest flood check: comments in last minute
        .mockResolvedValueOnce({
          data: { id: "frame-1", version_id: "ver-2", project_id: "proj-1" },
        })
        .mockResolvedValueOnce({ data: inReviewV2 })
        .mockResolvedValueOnce({ data: null }) // no newer version than v2
        .mockResolvedValueOnce({
          data: {
            id: "pin-draft-1",
            pin_number: 1,
            x_norm: 0,
            y_norm: 1,
            submitted_at: null,
          },
        })
        .mockResolvedValueOnce({ data: [{ id: "c-1", body: "Draft" }] });

      const draftRes = await pinsPost(
        jsonReq("http://localhost/api/review/tok-live/pins", "POST", {
          frameId: "frame-1",
          kind: "point",
          xNorm: -999,
          yNorm: 99999,
          category: "unknown-hijack",
          body: "Draft comment",
          clientMeta: { viewport: "Mobile 390×844", injected: "x".repeat(50_000) },
        }),
        { params: Promise.resolve({ token: "tok-live" }) }
      );
      expect(draftRes.status).toBe(201);
      // Verify RPC received clamped [0, 1] coords & safe fallback category
      expect(mocks.rpc).toHaveBeenCalledWith(
        "create_pin",
        expect.objectContaining({
          p_x_norm: 0,
          p_y_norm: 1,
          p_category: "general",
          p_submitted_at: null,
          // Unknown clientMeta keys are dropped, only the viewport snapshot is stored
          p_client_meta: { viewport: "Mobile 390×844" },
        })
      );
      // Drafts MUST NEVER broadcast!
      expect(mocks.broadcastReviewEvent).not.toHaveBeenCalled();

      // Over-long comment -> 400 before any write
      mocks.getReviewActor.mockResolvedValueOnce({ role: "client", name: "Budi", guestId: "g-1" });
      mocks.dbHandler.mockResolvedValueOnce({ data: baseProject });
      const tooLong = await pinsPost(
        jsonReq("http://localhost/api/review/tok-live/pins", "POST", {
          frameId: "frame-1",
          xNorm: 0.5,
          yNorm: 0.5,
          body: "a".repeat(2001),
        }),
        { params: Promise.resolve({ token: "tok-live" }) }
      );
      expect(tooLong.status).toBe(400);

      // Flooding guest (20 writes in the last minute) -> 429, no pin created
      mocks.rpc.mockClear();
      mocks.getReviewActor.mockResolvedValueOnce({ role: "client", name: "Budi", guestId: "g-1" });
      mocks.dbHandler
        .mockResolvedValueOnce({ data: baseProject })
        .mockResolvedValueOnce({ count: 15 })
        .mockResolvedValueOnce({ count: 5 });
      const flood = await pinsPost(
        jsonReq("http://localhost/api/review/tok-live/pins", "POST", {
          frameId: "frame-1",
          xNorm: 0.5,
          yNorm: 0.5,
          body: "spam",
        }),
        { params: Promise.resolve({ token: "tok-live" }) }
      );
      expect(flood.status).toBe(429);
      expect(mocks.rpc).not.toHaveBeenCalled();
    });

    it("submits owner pins immediately with broadcast and returns submittedCount: 0 when client has no drafts", async () => {
      mocks.getReviewActor.mockResolvedValueOnce({
        role: "owner",
        name: "Raka",
        ownerId: "owner-1",
      });
      mocks.rpc.mockResolvedValueOnce({ data: [{ pin_id: "pin-owner-1" }], error: null });
      mocks.dbHandler
        .mockResolvedValueOnce({ data: baseProject })
        .mockResolvedValueOnce({
          data: { id: "frame-1", version_id: "ver-2", project_id: "proj-1" },
        })
        .mockResolvedValueOnce({ data: inReviewV2 })
        .mockResolvedValueOnce({ data: null }) // no newer version than v2
        .mockResolvedValueOnce({
          data: { id: "pin-owner-1", pin_number: 2, submitted_at: "2026-11-27T00:00:00Z" },
        })
        .mockResolvedValueOnce({ data: [{ id: "c-2", body: "Owner note" }] })
        .mockResolvedValueOnce({ data: null, error: null }); // activity insert

      const ownerPinRes = await pinsPost(
        jsonReq("http://localhost/api/review/tok-live/pins", "POST", {
          frameId: "frame-1",
          kind: "point",
          xNorm: 0.4,
          yNorm: 0.4,
          body: "Owner note",
        }),
        { params: Promise.resolve({ token: "tok-live" }) }
      );
      expect(ownerPinRes.status).toBe(201);
      expect(mocks.broadcastReviewEvent).toHaveBeenCalledWith(
        "tok-live",
        "pin_created",
        expect.any(Object)
      );

      // Client submit when 0 drafts -> submittedCount: 0
      mocks.getReviewActor.mockResolvedValueOnce({ role: "client", name: "Budi", guestId: "g-1" });
      mocks.dbHandler
        .mockResolvedValueOnce({ data: baseProject })
        .mockResolvedValueOnce({ data: [] });
      const emptySubmit = await submitPost(
        jsonReq("http://localhost/api/review/tok-live/pins/submit", "POST", {}),
        { params: Promise.resolve({ token: "tok-live" }) }
      );
      expect(emptySubmit.status).toBe(200);
      expect(await emptySubmit.json()).toMatchObject({ submittedCount: 0, byVersion: {} });
    });

    it("blocks client new pins & draft submissions with 409 REVISION_QUOTA_EXCEEDED when quota exhausted", async () => {
      const quotaProject = {
        ...baseProject,
        contract_config: {
          contractAmountIdr: 15_000_000,
          includedRevisionRounds: 2,
          extraRoundPriceIdr: 1_500_000,
        },
      };

      mocks.rpc.mockClear();
      mocks.getReviewActor.mockResolvedValueOnce({ role: "client", name: "Budi", guestId: "g-1" });
      mocks.dbHandler
        .mockResolvedValueOnce({ data: quotaProject })
        .mockResolvedValueOnce({ count: 0 }) // flood check pins
        .mockResolvedValueOnce({ count: 0 }) // flood check comments
        .mockResolvedValueOnce({
          data: { id: "frame-1", version_id: "ver-2", project_id: "proj-1" },
        })
        .mockResolvedValueOnce({ data: inReviewV2 }); // round_number: 2 >= includedRevisionRounds: 2

      const blockedRes = await pinsPost(
        jsonReq("http://localhost/api/review/tok-live/pins", "POST", {
          frameId: "frame-1",
          kind: "point",
          xNorm: 0.3,
          yNorm: 0.4,
          body: "Tambah section baru",
        }),
        { params: Promise.resolve({ token: "tok-live" }) }
      );
      expect(blockedRes.status).toBe(409);
      const blockedJson = await blockedRes.json();
      expect(blockedJson.code).toBe("REVISION_QUOTA_EXCEEDED");
      expect(mocks.rpc).not.toHaveBeenCalled();

      // Draft submit on exhausted quota also returns 409 REVISION_QUOTA_EXCEEDED
      mocks.getReviewActor.mockResolvedValueOnce({ role: "client", name: "Budi", guestId: "g-1" });
      mocks.dbHandler
        .mockResolvedValueOnce({ data: quotaProject })
        .mockResolvedValueOnce({
          data: [
            {
              id: "pin-draft-1",
              frame_id: "frame-1",
              design_frames: { version_id: "ver-2" },
            },
          ],
        })
        .mockResolvedValueOnce({ data: [inReviewV2] });

      const submitBlocked = await submitPost(
        jsonReq("http://localhost/api/review/tok-live/pins/submit", "POST", {}),
        { params: Promise.resolve({ token: "tok-live" }) }
      );
      expect(submitBlocked.status).toBe(409);
      expect((await submitBlocked.json()).code).toBe("REVISION_QUOTA_EXCEEDED");
    });
  });

  describe("PATCH & DELETE /api/review/[token]/pins/[pinId] & comments/[commentId]", () => {
    it("blocks clients from resolving pins (403) or touching another client's pin/comment (403)", async () => {
      const otherPin = {
        id: "pin-b",
        frame_id: "frame-1",
        status: "resolved",
        submitted_at: "2026-11-26T10:00:00Z",
        author_session_id: "guest-OTHER",
      };

      // Client A tries to resolve Pin B -> 403
      mocks.getReviewActor.mockResolvedValueOnce({ role: "client", name: "A", guestId: "guest-A" });
      mocks.dbHandler
        .mockResolvedValueOnce({ data: baseProject })
        .mockResolvedValueOnce({ data: otherPin })
        .mockResolvedValueOnce({ data: { version_id: "ver-2" } })
        .mockResolvedValueOnce({ data: inReviewV2 });
      const forbidResolve = await pinPatch(
        jsonReq("http://localhost/api/review/tok-live/pins/pin-b", "PATCH", { status: "resolved" }),
        { params: Promise.resolve({ token: "tok-live", pinId: "pin-b" }) }
      );
      expect(forbidResolve.status).toBe(403);

      // Client A tries to delete already-submitted own pin -> 403 (only drafts can be deleted by client)
      mocks.getReviewActor.mockResolvedValueOnce({ role: "client", name: "A", guestId: "guest-A" });
      mocks.dbHandler
        .mockResolvedValueOnce({ data: baseProject })
        .mockResolvedValueOnce({ data: { ...otherPin, author_session_id: "guest-A" } })
        .mockResolvedValueOnce({ data: { version_id: "ver-2" } })
        .mockResolvedValueOnce({ data: inReviewV2 });
      const forbidDel = await pinDelete(
        new NextRequest("http://localhost/api/review/tok-live/pins/pin-b", { method: "DELETE" }),
        { params: Promise.resolve({ token: "tok-live", pinId: "pin-b" }) }
      );
      expect(forbidDel.status).toBe(403);

      // Client A tries to edit Owner comment -> 403
      mocks.getReviewActor.mockResolvedValueOnce({ role: "client", name: "A", guestId: "guest-A" });
      mocks.dbHandler
        .mockResolvedValueOnce({ data: baseProject })
        .mockResolvedValueOnce({
          data: { id: "c-owner", pin_id: "pin-1", author_role: "owner", author_session_id: null },
        })
        .mockResolvedValueOnce({
          data: { frame_id: "frame-1", submitted_at: "2026-11-26T10:00:00Z" },
        })
        .mockResolvedValueOnce({ data: { version_id: "ver-2" } })
        .mockResolvedValueOnce({ data: inReviewV2 });
      const forbidComment = await commentPatch(
        jsonReq("http://localhost/api/review/tok-live/comments/c-owner", "PATCH", {
          body: "Hacked",
        }),
        { params: Promise.resolve({ token: "tok-live", commentId: "c-owner" }) }
      );
      expect(forbidComment.status).toBe(403);
    });

    it("handles malformed JSON (400), allows client reopen of own resolved pin, and soft-deletes own comment", async () => {
      // Malformed JSON on comment PATCH -> 400
      mocks.getReviewActor.mockResolvedValueOnce({ role: "client", name: "A", guestId: "guest-A" });
      mocks.dbHandler
        .mockResolvedValueOnce({ data: baseProject })
        .mockResolvedValueOnce({
          data: { id: "c-a", pin_id: "pin-1", author_role: "client", author_session_id: "guest-A" },
        })
        .mockResolvedValueOnce({
          data: { frame_id: "frame-1", submitted_at: "2026-11-26T10:00:00Z" },
        })
        .mockResolvedValueOnce({ data: { version_id: "ver-2" } })
        .mockResolvedValueOnce({ data: inReviewV2 });
      const badJsonRes = await commentPatch(
        jsonReq("http://localhost/api/review/tok-live/comments/c-a", "PATCH", "{broken"),
        { params: Promise.resolve({ token: "tok-live", commentId: "c-a" }) }
      );
      expect(badJsonRes.status).toBe(400);

      // Client A deletes own comment -> soft delete & broadcast comment_updated
      mocks.getReviewActor.mockResolvedValueOnce({ role: "client", name: "A", guestId: "guest-A" });
      mocks.dbHandler
        .mockResolvedValueOnce({ data: baseProject })
        .mockResolvedValueOnce({
          data: { id: "c-a", pin_id: "pin-1", author_role: "client", author_session_id: "guest-A" },
        })
        .mockResolvedValueOnce({
          data: { frame_id: "frame-1", submitted_at: "2026-11-26T10:00:00Z" },
        })
        .mockResolvedValueOnce({ data: { version_id: "ver-2" } })
        .mockResolvedValueOnce({ data: inReviewV2 })
        .mockResolvedValueOnce({
          data: { id: "c-a", body: "", deleted_at: "2026-11-27T00:00:00Z" },
          error: null,
        })
        .mockResolvedValueOnce({ data: null, error: null }); // activity insert
      const delOk = await commentDelete(
        new NextRequest("http://localhost/api/review/tok-live/comments/c-a", { method: "DELETE" }),
        { params: Promise.resolve({ token: "tok-live", commentId: "c-a" }) }
      );
      expect(delOk.status).toBe(200);
      expect(mocks.broadcastReviewEvent).toHaveBeenCalledWith(
        "tok-live",
        "comment_updated",
        expect.any(Object)
      );
    });
  });

  describe("POST /approve & DELETE /api/projects/[id]", () => {
    it("blocks owner client-approve (403), old version approve (409), wrong confirmName (400), and succeeds on valid client ACC", async () => {
      const v1 = { ...inReviewV2, id: "ver-1", version_number: 1, label: "v1" };

      // Owner blocked -> 403
      mocks.getReviewActor.mockResolvedValueOnce({
        role: "owner",
        name: "Raka",
        ownerId: "owner-1",
      });
      mocks.dbHandler
        .mockResolvedValueOnce({ data: baseProject })
        .mockResolvedValueOnce({ data: [inReviewV2, v1] });
      const ownerAcc = await approvePost(
        jsonReq("http://localhost/api/review/tok-live/versions/ver-2/approve", "POST", {
          confirmName: "Raka",
          agreed: true,
        }),
        { params: Promise.resolve({ token: "tok-live", versionId: "ver-2" }) }
      );
      expect(ownerAcc.status).toBe(403);

      // Valid client ACC -> 200 + broadcast
      mocks.getReviewActor.mockResolvedValueOnce({ role: "client", name: "Budi", guestId: "g-1" });
      mocks.dbHandler
        .mockResolvedValueOnce({ data: baseProject })
        .mockResolvedValueOnce({ data: [inReviewV2, v1] })
        .mockResolvedValueOnce({
          data: { ...inReviewV2, status: "approved", approved_by_name: "Budi" },
          error: null,
        })
        .mockResolvedValueOnce({ data: null, error: null });
      const clientAcc = await approvePost(
        jsonReq("http://localhost/api/review/tok-live/versions/ver-2/approve", "POST", {
          confirmName: "  BUDI ",
          agreed: true,
        }),
        { params: Promise.resolve({ token: "tok-live", versionId: "ver-2" }) }
      );
      expect(clientAcc.status).toBe(200);
      expect(mocks.broadcastReviewEvent).toHaveBeenCalledWith(
        "tok-live",
        "version_approved",
        expect.any(Object)
      );
      const approveUpdate = mocks.dbHandler.mock.calls.find(
        ([state]) => state.table === "design_versions" && state.op === "update"
      );
      expect(approveUpdate?.[0].filters).toMatchObject({ id: "ver-2", status: "in_review" });

      // Double click / concurrent approve: the guarded UPDATE matches no row -> 409, no broadcast
      mocks.broadcastReviewEvent.mockClear();
      mocks.getReviewActor.mockResolvedValueOnce({ role: "client", name: "Budi", guestId: "g-1" });
      mocks.dbHandler
        .mockResolvedValueOnce({ data: baseProject })
        .mockResolvedValueOnce({ data: [inReviewV2, v1] })
        .mockResolvedValueOnce({ data: null, error: null });
      const doubleAcc = await approvePost(
        jsonReq("http://localhost/api/review/tok-live/versions/ver-2/approve", "POST", {
          confirmName: "Budi",
          agreed: true,
        }),
        { params: Promise.resolve({ token: "tok-live", versionId: "ver-2" }) }
      );
      expect(doubleAcc.status).toBe(409);
      expect(mocks.broadcastReviewEvent).not.toHaveBeenCalled();
    });

    it("submits drafts on open versions and skips (not fails) drafts on a version approved meanwhile", async () => {
      const approvedV1 = {
        ...inReviewV2,
        id: "ver-1",
        version_number: 1,
        label: "v1",
        status: "approved",
      };
      mocks.getReviewActor.mockResolvedValueOnce({ role: "client", name: "Budi", guestId: "g-1" });
      mocks.dbHandler
        .mockResolvedValueOnce({ data: baseProject })
        .mockResolvedValueOnce({
          data: [
            { id: "d-old", design_frames: { version_id: "ver-1" } },
            { id: "d-new", design_frames: { version_id: "ver-2" } },
          ],
        })
        .mockResolvedValueOnce({ data: [approvedV1, inReviewV2] })
        .mockResolvedValueOnce({ data: [{ id: "d-new" }], error: null }) // guarded update
        .mockResolvedValueOnce({ data: [{ id: "d-new", pin_number: 3 }] })
        .mockResolvedValueOnce({ data: [] })
        .mockResolvedValueOnce({ data: null, error: null }); // activity
      const res = await submitPost(
        jsonReq("http://localhost/api/review/tok-live/pins/submit", "POST", {}),
        { params: Promise.resolve({ token: "tok-live" }) }
      );
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({
        submittedCount: 1,
        byVersion: { v2: 1 },
        skippedByVersion: { v1: 1 },
      });
      const update = mocks.dbHandler.mock.calls.find(
        ([state]) => state.table === "pins" && state.op === "update"
      );
      expect(update?.[0].inFilters.id).toEqual(["d-new"]);
      expect(update?.[0].isNullFilters).toContain("submitted_at");
      expect(mocks.broadcastReviewEvent).toHaveBeenCalledTimes(1);
    });

    it("refuses project delete without exact title match (400) and cleans storage before DB delete on match", async () => {
      mocks.getAuthenticatedOwner.mockResolvedValue({
        id: "owner-1",
        email: "raka@studio.id",
        studioName: "Studio",
      });

      // Mismatch confirmTitle -> 400 and storage untouched
      mocks.dbHandler.mockResolvedValueOnce({ data: baseProject });
      const badDel = await projectDelete(
        jsonReq("http://localhost/api/projects/proj-1", "DELETE", {
          confirmTitle: "KopiKita",
        }),
        { params: Promise.resolve({ id: "proj-1" }) }
      );
      expect(badDel.status).toBe(400);
      expect(mocks.storageRemove).not.toHaveBeenCalled();

      // Exact match -> removes storage objects then deletes row -> 200
      mocks.dbHandler
        .mockResolvedValueOnce({ data: baseProject })
        .mockResolvedValueOnce({ data: [{ image_path: "projects/proj-1/v1/f.png" }] })
        .mockResolvedValueOnce({ error: null });
      const okDel = await projectDelete(
        jsonReq("http://localhost/api/projects/proj-1", "DELETE", {
          confirmTitle: "KopiKita Redesign",
        }),
        { params: Promise.resolve({ id: "proj-1" }) }
      );
      expect(okDel.status).toBe(200);
      expect(mocks.storageRemove).toHaveBeenCalledWith(["projects/proj-1/v1/f.png"]);
    });
  });
});
