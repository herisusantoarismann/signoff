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

import { POST as proposeChangeOrder } from "@/app/api/projects/[id]/change-orders/route";
import { POST as respondChangeOrder } from "@/app/api/review/[token]/change-orders/[changeOrderId]/respond/route";
import { PATCH as patchPin } from "@/app/api/review/[token]/pins/[pinId]/route";

const OWNER = { id: "owner-1", email: "owner@studio.test", studioName: "Studio Senja" };
const CLIENT_ACTOR = { role: "client" as const, name: "Budi — KopiKita", guestId: "guest-1" };
const OWNER_ACTOR = { role: "owner" as const, name: "Studio Senja", ownerId: "owner-1" };

const UUID_PIN = "11111111-1111-4111-8111-111111111111";
const UUID_CO = "22222222-2222-4222-8222-222222222222";

const baseProject = {
  id: "proj-1",
  owner_id: "owner-1",
  title: "KopiKita",
  client_name: "Budi",
  share_token: "tok-live",
  passcode_hash: null,
  contract_config: {
    contractAmountIdr: 15_000_000,
    includedRevisionRounds: 2,
    extraRoundPriceIdr: 1_500_000,
  },
  review_due_at: null,
  owner_last_viewed_at: null,
  archived_at: null,
  created_at: "2026-12-01T00:00:00Z",
};

function req(url: string, body?: unknown) {
  return new NextRequest(`https://signoff.test${url}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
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

describe("Phase 2.2 API: scope tagging & Change Orders", () => {
  it("PATCH pin scope_status: owner marks out_of_scope, logs activity & broadcasts; client gets 403", async () => {
    const pinRow = {
      id: UUID_PIN,
      frame_id: "frame-1",
      project_id: "proj-1",
      pin_number: 3,
      scope_status: "in_scope",
      submitted_at: "2026-12-01T10:00:00Z",
    };

    h.fake.setHandler(
      routeDb({
        "projects:select": { data: baseProject },
        "pins:select": { data: pinRow },
        "design_frames:select": { data: { version_id: "ver-2" } },
        "design_versions:select": { data: { id: "ver-2", label: "v2", status: "in_review" } },
        "pins:update": (s: QueryState) => ({
          data: { ...pinRow, ...(s.payload as object) },
        }),
        "pin_comments:select": { data: [] },
      })
    );

    h.actor.mockResolvedValueOnce(CLIENT_ACTOR);
    const forbid = await patchPin(
      patchReq("/api/review/tok-live/pins/p1", { scope_status: "out_of_scope" }),
      params({ token: "tok-live", pinId: UUID_PIN })
    );
    expect(forbid.status).toBe(403);

    h.actor.mockResolvedValueOnce(OWNER_ACTOR);
    const ok = await patchPin(
      patchReq("/api/review/tok-live/pins/p1", { scope_status: "out_of_scope" }),
      params({ token: "tok-live", pinId: UUID_PIN })
    );
    expect(ok.status).toBe(200);
    expect((await ok.json()).pin.scope_status).toBe("out_of_scope");
    expect(h.fake.callsFor("project_activity", "insert")[0].payload).toMatchObject({
      action_type: "pin_scope_changed",
      metadata: { pinNumber: 3, scopeStatus: "out_of_scope" },
    });
    expect(h.broadcast).toHaveBeenCalledWith("tok-live", "pin_updated", expect.any(Object));
  });

  it("POST /api/projects/[id]/change-orders validates, syncs pin scope, inserts row & broadcasts", async () => {
    h.owner.mockResolvedValueOnce(null);
    expect(
      (
        await proposeChangeOrder(
          req("/api/projects/proj-1/change-orders", {}),
          params({ id: "proj-1" })
        )
      ).status
    ).toBe(401);

    h.fake.setHandler(
      routeDb({
        "projects:select": { data: baseProject },
        "pins:select": {
          data: {
            id: UUID_PIN,
            frame_id: "frame-1",
            project_id: "proj-1",
            pin_number: 2,
            scope_status: "in_scope",
            submitted_at: "2026-12-01T10:00:00Z",
          },
        },
        "design_frames:select": { data: { version_id: "ver-2" } },
        "design_versions:select": { data: { id: "ver-2", label: "v2", status: "in_review" } },
        "pins:update": (s: QueryState) => ({
          data: { id: UUID_PIN, pin_number: 2, ...(s.payload as object) },
        }),
        "pin_comments:select": { data: [] },
        "change_orders:insert": (s: QueryState) => ({
          data: { id: UUID_CO, ...(s.payload as object), created_at: "2026-12-07T00:00:00Z" },
        }),
      })
    );

    const res = await proposeChangeOrder(
      req("/api/projects/proj-1/change-orders", {
        kind: "out_of_scope_pin",
        pinId: UUID_PIN,
        title: "Animasi hero kustom",
        amountIdr: 2_000_000,
      }),
      params({ id: "proj-1" })
    );
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.changeOrder).toMatchObject({
      kind: "out_of_scope_pin",
      title: "Animasi hero kustom",
      amount_idr: 2_000_000,
      status: "proposed",
    });
    expect(body.pin.scope_status).toBe("out_of_scope");
    expect(h.broadcast).toHaveBeenCalledWith("tok-live", "pin_updated", expect.any(Object));
    expect(h.broadcast).toHaveBeenCalledWith(
      "tok-live",
      "change_order_updated",
      expect.any(Object)
    );
  });

  it("POST /api/review/[token]/change-orders/[id]/respond handles accept (updates quota), decline, role guard & race", async () => {
    const proposedOrder = {
      id: UUID_CO,
      project_id: "proj-1",
      pin_id: null,
      kind: "extra_round",
      title: "Putaran tambahan v4",
      amount_idr: 1_500_000,
      extra_rounds: 1,
      status: "proposed",
      proposed_by_name: "Studio Senja",
      accepted_by_name: null,
      accepted_at: null,
      declined_at: null,
      created_at: "2026-12-07T00:00:00Z",
    };

    h.fake.setHandler(
      routeDb({
        "projects:select": { data: baseProject },
        "change_orders:select": { data: proposedOrder },
        "change_orders:update": (s: QueryState) => ({
          data: { ...proposedOrder, ...(s.payload as object) },
        }),
        "design_versions:select": { data: { round_number: 2 } },
      })
    );

    // Owner cannot accept/decline on behalf of client (403)
    h.actor.mockResolvedValueOnce(OWNER_ACTOR);
    const ownerRes = await respondChangeOrder(
      req(`/api/review/tok-live/change-orders/${UUID_CO}/respond`, { decision: "accepted" }),
      params({ token: "tok-live", changeOrderId: UUID_CO })
    );
    expect(ownerRes.status).toBe(403);

    // Invalid decision -> 400
    h.actor.mockResolvedValueOnce(CLIENT_ACTOR);
    const badDecision = await respondChangeOrder(
      req(`/api/review/tok-live/change-orders/${UUID_CO}/respond`, { decision: "maybe" }),
      params({ token: "tok-live", changeOrderId: UUID_CO })
    );
    expect(badDecision.status).toBe(400);

    // Client accepts extra_round -> increments contractAmountIdr & includedRevisionRounds
    h.actor.mockResolvedValueOnce(CLIENT_ACTOR);
    const okRes = await respondChangeOrder(
      req(`/api/review/tok-live/change-orders/${UUID_CO}/respond`, { decision: "accepted" }),
      params({ token: "tok-live", changeOrderId: UUID_CO })
    );
    expect(okRes.status).toBe(200);
    const okJson = await okRes.json();
    expect(okJson.changeOrder.status).toBe("accepted");
    expect(okJson.contract_config).toEqual({
      contractAmountIdr: 16_500_000,
      includedRevisionRounds: 3,
      extraRoundPriceIdr: 1_500_000,
    });
    expect(h.fake.callsFor("projects", "update")[0].payload).toEqual({
      contract_config: {
        contractAmountIdr: 16_500_000,
        includedRevisionRounds: 3,
        extraRoundPriceIdr: 1_500_000,
      },
    });
    expect(h.fake.callsFor("project_activity", "insert")[0].payload).toMatchObject({
      action_type: "change_order_accepted",
      actor_name: "Budi — KopiKita",
    });

    // Atomic race check: concurrent respond loses eq(status, "proposed") -> 409
    h.fake.setHandler(
      routeDb({
        "projects:select": { data: baseProject },
        "change_orders:select": { data: proposedOrder },
        "change_orders:update": { data: null },
      })
    );
    h.actor.mockResolvedValueOnce(CLIENT_ACTOR);
    const raceRes = await respondChangeOrder(
      req(`/api/review/tok-live/change-orders/${UUID_CO}/respond`, { decision: "accepted" }),
      params({ token: "tok-live", changeOrderId: UUID_CO })
    );
    expect(raceRes.status).toBe(409);
  });
});
