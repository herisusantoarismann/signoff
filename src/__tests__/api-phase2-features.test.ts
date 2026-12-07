// @vitest-environment node
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeAdmin, routeDb, type FakeAdmin, type QueryState } from "./helpers/fake-supabase";

const h = vi.hoisted(() => ({
  fake: null as unknown as FakeAdmin,
  owner: vi.fn(),
  actor: vi.fn(),
  broadcast: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminSupabaseClient: () => h.fake.client }));
vi.mock("@/lib/supabase/broadcast", () => ({
  broadcastReviewEvent: (...a: unknown[]) => h.broadcast(...a),
}));
vi.mock("@/lib/security/actor", () => ({
  getAuthenticatedOwner: () => h.owner(),
  getReviewActor: () => h.actor(),
}));

import { GET as analyticsGet } from "@/app/api/analytics/route";
import { POST as projectsPost } from "@/app/api/projects/route";
import { PATCH as projectPatch } from "@/app/api/projects/[id]/route";
import { POST as votePost } from "@/app/api/review/[token]/pins/[pinId]/vote/route";
import { POST as verifyFixPost } from "@/app/api/review/[token]/pins/[pinId]/verify-fix/route";
import { POST as approvePost } from "@/app/api/review/[token]/versions/[versionId]/approve/route";

const OWNER = { id: "owner-1", email: "owner@studio.test", studioName: "Studio Senja" };
const CLIENT_ACTOR = { role: "client" as const, name: "Budi", guestId: "guest-1" };
const OWNER_ACTOR = { role: "owner" as const, name: "Studio Senja", ownerId: "owner-1" };

const UUID_PIN = "11111111-1111-4111-8111-111111111111";

const baseProject = {
  id: "proj-1",
  owner_id: "owner-1",
  title: "KopiKita",
  client_name: "Budi",
  share_token: "tok-live",
  passcode_hash: null,
  contract_config: null,
  final_approver_name: null as string | null,
  locale: "id" as "id" | "en",
  review_due_at: null,
  owner_last_viewed_at: null,
  archived_at: null,
  created_at: "2026-12-01T00:00:00Z",
};

function postReq(url: string, body?: unknown) {
  return new NextRequest(`https://signoff.test${url}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function patchReq(url: string, body: unknown) {
  return new NextRequest(`https://signoff.test${url}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

const params = <T>(p: T) => ({ params: Promise.resolve(p) });

beforeEach(() => {
  h.fake = createFakeAdmin();
  h.owner.mockReset().mockResolvedValue(OWNER);
  h.actor.mockReset().mockResolvedValue(null);
  h.broadcast.mockReset();
});

describe("Phase 2.3–2.7 API routes (votes, verify-fix, analytics, locale & approver)", () => {
  it("POST /api/review/[token]/pins/[pinId]/vote toggles upvote count and broadcasts", async () => {
    h.fake.setHandler(
      routeDb({
        "projects:select": { data: baseProject },
        "pins:select": {
          data: { id: UUID_PIN, frame_id: "frame-1", submitted_at: "2026-12-01T00:00:00Z" },
        },
        "design_frames:select": { data: { version_id: "ver-2" } },
        "design_versions:select": { data: { id: "ver-2", status: "in_review", label: "v2" } },
        "pin_votes:select": (s: QueryState) => (s.head ? { count: 1 } : { data: null }),
      })
    );

    h.actor.mockResolvedValueOnce(CLIENT_ACTOR);
    const addRes = await votePost(
      postReq(`/api/review/tok-live/pins/${UUID_PIN}/vote`),
      params({ token: "tok-live", pinId: UUID_PIN })
    );
    expect(addRes.status).toBe(200);
    expect(await addRes.json()).toEqual({
      pinId: UUID_PIN,
      vote_count: 1,
      viewer_has_voted: true,
    });
    expect(h.broadcast).toHaveBeenCalledWith("tok-live", "pin_updated", {
      pinId: UUID_PIN,
      vote_count: 1,
    });

    // Toggle off when existing vote found
    h.fake.setHandler(
      routeDb({
        "projects:select": { data: baseProject },
        "pins:select": {
          data: { id: UUID_PIN, frame_id: "frame-1", submitted_at: "2026-12-01T00:00:00Z" },
        },
        "design_frames:select": { data: { version_id: "ver-2" } },
        "design_versions:select": { data: { id: "ver-2", status: "in_review", label: "v2" } },
        "pin_votes:select": (s: QueryState) => (s.head ? { count: 0 } : { data: { id: "vote-1" } }),
      })
    );
    h.actor.mockResolvedValueOnce(CLIENT_ACTOR);
    const removeRes = await votePost(
      postReq(`/api/review/tok-live/pins/${UUID_PIN}/vote`),
      params({ token: "tok-live", pinId: UUID_PIN })
    );
    expect(removeRes.status).toBe(200);
    expect(await removeRes.json()).toEqual({
      pinId: UUID_PIN,
      vote_count: 0,
      viewer_has_voted: false,
    });
  });

  it("POST /api/review/[token]/pins/[pinId]/verify-fix handles confirmed and rejected with comment", async () => {
    const resolvedPin = {
      id: UUID_PIN,
      project_id: "proj-1",
      pin_number: 4,
      status: "resolved",
      submitted_at: "2026-12-01T00:00:00Z",
    };

    h.fake.setHandler(
      routeDb({
        "projects:select": { data: baseProject },
        "pins:select": { data: resolvedPin },
        "pins:update": (s: QueryState) => ({ data: { ...resolvedPin, ...(s.payload as object) } }),
        "pin_comments:insert": (s: QueryState) => ({
          data: { id: "c-new", ...(s.payload as object) },
        }),
        "pin_comments:select": { data: [{ id: "c-new", body: "Button masih kecil" }] },
      })
    );

    // Owner cannot verify fix on behalf of client (403)
    h.actor.mockResolvedValueOnce(OWNER_ACTOR);
    const ownerRes = await verifyFixPost(
      postReq(`/api/review/tok-live/pins/${UUID_PIN}/verify-fix`, { decision: "confirmed" }),
      params({ token: "tok-live", pinId: UUID_PIN })
    );
    expect(ownerRes.status).toBe(403);

    // Client confirms fix
    h.actor.mockResolvedValueOnce(CLIENT_ACTOR);
    const okRes = await verifyFixPost(
      postReq(`/api/review/tok-live/pins/${UUID_PIN}/verify-fix`, { decision: "confirmed" }),
      params({ token: "tok-live", pinId: UUID_PIN })
    );
    expect(okRes.status).toBe(200);
    expect((await okRes.json()).pin.client_verified_by_name).toBe("Budi");
    expect(h.fake.callsFor("project_activity", "insert")[0].payload).toMatchObject({
      action_type: "fix_confirmed",
      metadata: { pinNumber: 4 },
    });

    // Client rejects fix with optional comment -> reopens pin & broadcasts comment + pin update
    h.actor.mockResolvedValueOnce(CLIENT_ACTOR);
    const rejRes = await verifyFixPost(
      postReq(`/api/review/tok-live/pins/${UUID_PIN}/verify-fix`, {
        decision: "rejected",
        comment: "Button masih kecil",
      }),
      params({ token: "tok-live", pinId: UUID_PIN })
    );
    expect(rejRes.status).toBe(200);
    expect((await rejRes.json()).pin.status).toBe("open");
    expect(h.broadcast).toHaveBeenCalledWith("tok-live", "comment_created", expect.any(Object));
    expect(h.broadcast).toHaveBeenCalledWith("tok-live", "pin_updated", expect.any(Object));
  });

  it("GET /api/analytics requires auth and aggregates owner insights", async () => {
    h.owner.mockResolvedValueOnce(null);
    expect((await analyticsGet()).status).toBe(401);

    h.fake.setHandler(
      routeDb({
        "projects:select": {
          data: [
            {
              id: "p1",
              archived_at: null,
              contract_config: { contractAmountIdr: 12_000_000 },
            },
          ],
        },
        "design_versions:select": {
          data: [
            {
              project_id: "p1",
              round_number: 1,
              status: "approved",
              created_at: "2026-12-01T00:00:00Z",
              approved_at: "2026-12-03T00:00:00Z",
            },
          ],
        },
        "pins:select": {
          data: [
            {
              project_id: "p1",
              category: "layout",
              scope_status: "out_of_scope",
              submitted_at: "2026-12-02T00:00:00Z",
            },
          ],
        },
        "change_orders:select": {
          data: [{ project_id: "p1", status: "accepted", amount_idr: 1_500_000 }],
        },
      })
    );

    const res = await analyticsGet();
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.analytics).toMatchObject({
      totalProjects: 1,
      approvedProjects: 1,
      avgDaysToApproval: 2,
      avgRevisionRounds: 1,
      outOfScopePins: 1,
      outOfScopeSharePct: 100,
      totalContractValueIdr: 12_000_000,
      acceptedChangeOrderTotalIdr: 1_500_000,
    });
  });

  it("persists final_approver_name + locale and enforces designated PIC & bilingual approval statement", async () => {
    h.fake.setHandler(routeDb({ "projects:insert": { data: { id: "new-1" } } }));
    const badLocale = await projectsPost(postReq("/api/projects", { title: "Test", locale: "jp" }));
    expect(badLocale.status).toBe(400);

    const okCreate = await projectsPost(
      postReq("/api/projects", {
        title: "EN Client",
        final_approver_name: " Sarah CEO ",
        locale: "en",
      })
    );
    expect(okCreate.status).toBe(201);
    expect(h.fake.callsFor("projects", "insert")[0].payload).toMatchObject({
      final_approver_name: "Sarah CEO",
      locale: "en",
    });

    h.fake.setHandler(
      routeDb({
        "projects:select": { data: baseProject },
        "projects:update": (s: QueryState) => ({
          data: { id: "proj-1", ...(s.payload as object) },
        }),
      })
    );
    const okPatch = await projectPatch(
      patchReq("/api/projects/proj-1", { final_approver_name: "Pak Bos", locale: "en" }),
      params({ id: "proj-1" })
    );
    expect(okPatch.status).toBe(200);
    expect(h.fake.callsFor("projects", "update")[0].payload).toEqual({
      final_approver_name: "Pak Bos",
      locale: "en",
    });

    // Enforce designated PIC + English statement on approve endpoint
    const enProject = { ...baseProject, final_approver_name: "Sarah CEO", locale: "en" as const };
    const latestV2 = { id: "v2", version_number: 2, status: "in_review", label: "v2" };
    h.fake.setHandler(
      routeDb({
        "projects:select": { data: enProject },
        "design_versions:select": { data: [latestV2] },
        "design_versions:update": (s: QueryState) => ({
          data: { ...latestV2, ...(s.payload as object) },
        }),
      })
    );

    h.actor.mockResolvedValueOnce({ role: "client", name: "Alex", guestId: "g-2" });
    const blockedApprove = await approvePost(
      postReq("/api/review/tok-live/versions/v2/approve", { confirmName: "Alex", agreed: true }),
      params({ token: "tok-live", versionId: "v2" })
    );
    expect(blockedApprove.status).toBe(403);
    expect((await blockedApprove.json()).code).toBe("DESIGNATED_APPROVER_ONLY");

    h.actor.mockResolvedValueOnce({ role: "client", name: "Sarah CEO", guestId: "g-3" });
    const allowedApprove = await approvePost(
      postReq("/api/review/tok-live/versions/v2/approve", {
        confirmName: "Sarah CEO",
        agreed: true,
      }),
      params({ token: "tok-live", versionId: "v2" })
    );
    expect(allowedApprove.status).toBe(200);
    const appJson = await allowedApprove.json();
    expect(appJson.version.approval_statement).toBe(
      "I (Sarah CEO) approve design v2 as the final version."
    );
  });
});
