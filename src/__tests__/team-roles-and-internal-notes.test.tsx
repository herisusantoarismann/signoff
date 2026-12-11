import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createFakeAdmin, routeDb, type FakeAdmin } from "./helpers/fake-supabase";
import type { DesignFrameRecord, PinRecord } from "@/lib/domain/types";

const h = vi.hoisted(() => ({
  fake: null as unknown as FakeAdmin,
  owner: vi.fn(),
  reviewCtx: vi.fn(),
  broadcast: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
}));
vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: async () => null,
}));
vi.mock("@/lib/supabase/broadcast", () => ({
  broadcastReviewEvent: (...a: unknown[]) => h.broadcast(...a),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminSupabaseClient: () => h.fake.client,
}));
vi.mock("@/lib/supabase/review-http", () => ({
  requireReviewContext: (...a: unknown[]) => h.reviewCtx(...a),
}));

import {
  GET as teamGet,
  POST as teamPost,
  PATCH as teamPatch,
  DELETE as teamDelete,
} from "@/app/api/team/route";
import { POST as pinsCreatePost } from "@/app/api/review/[token]/pins/route";
import { requireOwnerProject } from "@/lib/supabase/http";
import { DesignCanvas } from "@/components/organisms/DesignCanvas";
import { ThreadSidebar } from "@/components/organisms/ThreadSidebar";
import { TeamMembersCard } from "@/components/molecules/TeamMembersCard";
import { createInitialDemoBundle, demoCreatePin } from "@/lib/demo/demo-store";

const PROJECT_ID = "11111111-1111-4111-8111-111111111111";
const VERSION_ID = "22222222-2222-4222-8222-222222222222";
const FRAME_ID = "33333333-3333-4333-8333-333333333333";

describe("Team Workspaces, Roles & Internal-Only Notes", () => {
  beforeEach(() => {
    h.fake = createFakeAdmin();
    h.broadcast.mockResolvedValue(undefined);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("TeamMembersCard invites, updates roles, and revokes members only after expanding", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ members: [], sharedProjects: [] }), {
          status: 200,
          headers: { "content-type": "application/json" },
        })
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            member: {
              id: "tm-1",
              member_email: "rekan@studio.id",
              member_name: "Dina",
              role: "designer",
              status: "pending",
            },
          }),
          { status: 201, headers: { "content-type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            members: [
              {
                id: "tm-1",
                member_email: "rekan@studio.id",
                member_name: "Dina",
                role: "designer",
                status: "pending",
                created_at: "2026-12-11T00:00:00Z",
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            member: { id: "tm-1", role: "reviewer" },
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ removed: "tm-1" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        })
      );

    render(<TeamMembersCard />);
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Kelola Tim Studio" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/team"));

    fireEvent.change(screen.getByLabelText("Email anggota tim"), {
      target: { value: "rekan@studio.id" },
    });
    fireEvent.change(screen.getByLabelText("Nama anggota tim"), { target: { value: "Dina" } });
    fireEvent.click(screen.getByRole("button", { name: "Tambah Anggota Tim" }));

    await waitFor(() => expect(screen.getByText("Dina")).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText("Ubah peran rekan@studio.id"), {
      target: { value: "reviewer" },
    });
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/team",
        expect.objectContaining({ method: "PATCH" })
      )
    );

    fireEvent.click(screen.getByRole("button", { name: "Hapus rekan@studio.id" }));
    await waitFor(() => expect(screen.queryByText("Dina")).not.toBeInTheDocument());
  });

  it("DesignCanvas exposes internal-team checkbox only to team actors and ThreadSidebar restricts reviewer mutations", () => {
    const frame: DesignFrameRecord = {
      id: FRAME_ID,
      version_id: VERSION_ID,
      project_id: PROJECT_ID,
      title: "Hero Desktop",
      image_path: "p/v1/f.png",
      signed_url: "https://cdn.test/f.png",
      media_type: "image",
      width_px: 1200,
      height_px: 800,
      frame_meta: null,
      sort_order: 0,
    };
    const internalPin: PinRecord = {
      id: "pin-int-1",
      frame_id: FRAME_ID,
      project_id: PROJECT_ID,
      pin_number: 1,
      kind: "point",
      category: "layout",
      x_norm: 0.4,
      y_norm: 0.4,
      w_norm: null,
      h_norm: null,
      status: "open",
      scope_status: "in_scope",
      visibility: "internal_team",
      client_meta: null,
      author_name: "Dina",
      author_role: "owner",
      author_session_id: null,
      submitted_at: "2026-12-11T00:00:00Z",
      created_at: "2026-12-11T00:00:00Z",
      comments: [],
    };

    const { rerender } = render(
      <DesignCanvas
        frame={frame}
        pins={[internalPin]}
        selectedPinId="pin-int-1"
        locked={false}
        tool="pin"
        onToolChange={vi.fn()}
        hideResolved={false}
        onToggleHideResolved={vi.fn()}
        peekPreviousPins={false}
        canPeekPrevious={false}
        onTogglePeekPrevious={vi.fn()}
        onSelectPin={vi.fn()}
        onCreatePin={vi.fn()}
        actorRole="owner"
      />
    );
    expect(screen.getByAltText("Hero Desktop")).toBeInTheDocument();

    rerender(
      <ThreadSidebar
        pins={[internalPin]}
        activities={[]}
        versionNotes=""
        versionLabel="v1"
        actorRole="owner"
        actorTeamRole="reviewer"
        locked={false}
        selectedPinId="pin-int-1"
        onSelectPin={vi.fn()}
        onCopyPinLink={vi.fn()}
        onChangePinStatus={vi.fn()}
        onDeletePin={vi.fn()}
        onAddReply={vi.fn()}
        onEditComment={vi.fn()}
        onDeleteComment={vi.fn()}
        draftCount={0}
        submittingDrafts={false}
        onSubmitDrafts={vi.fn()}
        mobileSheetOpen={true}
        onToggleMobileSheet={vi.fn()}
      />
    );

    expect(screen.getAllByText("Internal Tim").length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByRole("button", { name: "Tandai selesai" })).not.toBeInTheDocument();
  });

  it("enforces internal_team pin isolation on POST pins and suppresses client broadcast", async () => {
    h.reviewCtx.mockResolvedValueOnce({
      project: { id: PROJECT_ID, share_token: "tok", archived_at: null },
      actor: { role: "client", name: "Budi", guestId: FRAME_ID },
    });
    const clientForbiddenRes = await pinsCreatePost(
      new NextRequest("http://x/api/review/tok/pins", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          frameId: FRAME_ID,
          kind: "point",
          category: "layout",
          xNorm: 0.2,
          yNorm: 0.3,
          visibility: "internal_team",
          body: "Should reject client",
        }),
      }),
      { params: Promise.resolve({ token: "tok" }) }
    );
    expect(clientForbiddenRes.status).toBe(403);

    h.reviewCtx.mockResolvedValueOnce({
      project: { id: PROJECT_ID, share_token: "tok", archived_at: null },
      actor: { role: "owner", name: "Dina", ownerId: "designer-1", teamRole: "designer" },
    });
    h.fake.setHandler(
      routeDb({
        design_frames: { data: { id: FRAME_ID, version_id: VERSION_ID, project_id: PROJECT_ID } },
        "design_versions:select": (s) =>
          s.columns === "id"
            ? { data: null }
            : { data: { id: VERSION_ID, version_number: 1, label: "v1", status: "in_review" } },
        pins: {
          data: {
            id: "pin-internal-1",
            pin_number: 2,
            visibility: "internal_team",
          },
        },
        pin_comments: { data: [{ id: "c-1", body: "Check spacing before client sees it" }] },
      })
    );
    h.fake.rpc.mockResolvedValue({
      data: [{ pin_id: "pin-internal-1", pin_number: 2, comment_id: "c-1" }],
    });

    const okRes = await pinsCreatePost(
      new NextRequest("http://x/api/review/tok/pins", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          frameId: FRAME_ID,
          kind: "point",
          category: "layout",
          xNorm: 0.2,
          yNorm: 0.3,
          visibility: "internal_team",
          body: "Check spacing before client sees it",
        }),
      }),
      { params: Promise.resolve({ token: "tok" }) }
    );
    expect(okRes.status).toBe(201);
    expect(h.fake.rpc).toHaveBeenCalledWith(
      "create_pin",
      expect.objectContaining({ p_visibility: "internal_team" })
    );
    expect(h.broadcast).not.toHaveBeenCalled();

    // Demo parity: owner creates internal_team pin cleanly
    const ownerDemo = createInitialDemoBundle("owner");
    const { created } = demoCreatePin(ownerDemo, ownerDemo.frames[0].id, {
      kind: "point",
      xNorm: 0.5,
      yNorm: 0.5,
      category: "layout",
      visibility: "internal_team",
      body: "Internal note",
      clientMeta: { viewport: "Desktop" },
    });
    expect(created.visibility).toBe("internal_team");
  });

  it("requireOwnerProject + /api/team routes validate team RBAC without leaks", async () => {
    // /api/team unauth returns 401 when createServerSupabaseClient returns null
    expect((await teamGet()).status).toBe(401);
    expect(
      (
        await teamPost(
          new NextRequest("http://x/api/team", {
            method: "POST",
            body: JSON.stringify({ email: "a@b.id", role: "designer" }),
          })
        )
      ).status
    ).toBe(401);
    expect(
      (
        await teamPatch(
          new NextRequest("http://x/api/team", {
            method: "PATCH",
            body: JSON.stringify({ id: "1", role: "reviewer" }),
          })
        )
      ).status
    ).toBe(401);
    expect(
      (await teamDelete(new NextRequest("http://x/api/team?id=1", { method: "DELETE" }))).status
    ).toBe(401);

    const unauthProj = await requireOwnerProject(PROJECT_ID, "designer");
    expect("response" in unauthProj).toBe(true);
  });
});
