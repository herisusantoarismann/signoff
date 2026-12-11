import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createFakeAdmin, routeDb, type FakeAdmin } from "./helpers/fake-supabase";
import { ClientsPortalCard } from "@/components/molecules/ClientsPortalCard";
import ClientPortalPage from "@/app/c/[clientToken]/page";

const h = vi.hoisted(() => ({
  fake: null as unknown as FakeAdmin,
  owner: vi.fn(),
  createSignedUrl: vi.fn(),
  portalToken: "portal-kopi-123",
}));

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  useParams: () => ({ clientToken: h.portalToken }),
}));
vi.mock("@/lib/security/actor", () => ({
  getAuthenticatedOwner: () => h.owner(),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminSupabaseClient: () => ({
    ...h.fake.client,
    storage: {
      from: () => ({
        createSignedUrl: h.createSignedUrl,
      }),
    },
  }),
}));

import {
  GET as clientsGet,
  POST as clientsPost,
  PATCH as clientsPatch,
  DELETE as clientsDelete,
} from "@/app/api/clients/route";
import { GET as portalGet } from "@/app/api/portal/[clientToken]/route";

describe("Client Portal (/c/[clientToken])", () => {
  beforeEach(() => {
    h.fake = createFakeAdmin();
    h.owner.mockResolvedValue({ id: "owner-1", email: "raka@studio.id", studioName: "Studio" });
    h.createSignedUrl.mockResolvedValue({ data: { signedUrl: "https://cdn.test/logo.png" } });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("handles owner client CRUD, project assignment, and sanitized portal GET", async () => {
    h.fake.setHandler(
      routeDb({
        clients: {
          data: {
            id: "client-1",
            owner_id: "owner-1",
            name: "Budi",
            company: "KopiKita",
            portal_token: "portal-kopi-123",
            created_at: "2026-12-11T00:00:00Z",
          },
        },
        profiles: {
          data: {
            studio_name: "Raka Studio",
            brand_logo_path: "branding/owner-1/logo.png",
            brand_accent_color: "#0EA5E9",
            hide_signoff_badge: true,
          },
        },
        projects: {
          data: [
            {
              id: "proj-1",
              title: "Website KopiKita",
              share_token: "share-1",
              passcode_hash: "secret-hash",
              review_due_at: null,
              archived_at: null,
              created_at: "2026-12-01T00:00:00Z",
            },
          ],
        },
        design_versions: {
          data: [
            {
              id: "ver-1",
              project_id: "proj-1",
              version_number: 2,
              label: "v2",
              status: "approved",
              approved_by_name: "Budi",
              approved_at: "2026-12-10T10:00:00Z",
              created_at: "2026-12-09T10:00:00Z",
            },
          ],
        },
        change_orders: {
          data: [
            {
              id: "co-1",
              project_id: "proj-1",
              title: "Tambah halaman menu",
              amount_idr: 750000,
              status: "accepted",
              created_at: "2026-12-08T10:00:00Z",
            },
          ],
        },
        payment_invoices: {
          data: [
            {
              id: "inv-1",
              project_id: "proj-1",
              title: "Pelunasan Website",
              amount_idr: 3000000,
              status: "unpaid",
              payment_url: null,
              paid_at: null,
              created_at: "2026-12-10T12:00:00Z",
            },
          ],
        },
      })
    );

    expect((await clientsGet()).status).toBe(200);
    const badPost = await clientsPost(
      new NextRequest("http://x/api/clients", {
        method: "POST",
        body: JSON.stringify({ name: "  " }),
      })
    );
    expect(badPost.status).toBe(400);

    const okPost = await clientsPost(
      new NextRequest("http://x/api/clients", {
        method: "POST",
        body: JSON.stringify({ name: "Budi", company: "KopiKita", email: "budi@kopi.id" }),
      })
    );
    expect(okPost.status).toBe(201);

    const assignPatch = await clientsPatch(
      new NextRequest("http://x/api/clients", {
        method: "PATCH",
        body: JSON.stringify({ assignProjectId: "proj-1", clientId: "client-1" }),
      })
    );
    expect(assignPatch.status).toBe(200);

    const portalRes = await portalGet(new NextRequest("http://x/api/portal/portal-kopi-123"), {
      params: Promise.resolve({ clientToken: "portal-kopi-123" }),
    });
    expect(portalRes.status).toBe(200);
    const portalJson = await portalRes.json();
    expect(portalJson.studioName).toBe("Raka Studio");
    expect(portalJson.branding.brandAccentColor).toBe("#0EA5E9");
    expect(portalJson.projects[0].has_passcode).toBe(true);
    expect(JSON.stringify(portalJson)).not.toContain("secret-hash");
    expect(portalJson.projects[0].approved_versions).toHaveLength(1);
    expect(portalJson.changeOrders[0].amount_idr).toBe(750000);
    expect(portalJson.paymentInvoices[0].status).toBe("unpaid");

    expect(
      (
        await clientsDelete(
          new NextRequest("http://x/api/clients?id=client-1", { method: "DELETE" })
        )
      ).status
    ).toBe(200);
  });

  it("ClientsPortalCard lazily loads clients and assigns projects cleanly", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ clients: [] }), {
          status: 200,
          headers: { "content-type": "application/json" },
        })
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            client: {
              id: "c-1",
              name: "Budi",
              company: "KopiKita",
              email: null,
              portal_token: "tok-budi",
            },
          }),
          { status: 201, headers: { "content-type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ assigned: { id: "p-1", client_id: "c-1" } }), {
          status: 200,
          headers: { "content-type": "application/json" },
        })
      );

    render(<ClientsPortalCard projects={[{ id: "p-1", title: "App KopiKita" }]} />);
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Kelola Portal Klien" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/clients"));

    fireEvent.change(screen.getByLabelText("Nama klien portal"), { target: { value: "Budi" } });
    fireEvent.click(screen.getByRole("button", { name: "Buat Portal Klien" }));
    await waitFor(() => expect(screen.getByText("/c/tok-budi")).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText("Portal untuk App KopiKita"), {
      target: { value: "c-1" },
    });
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/clients",
        expect.objectContaining({ method: "PATCH" })
      )
    );
  });

  it("ClientPortalPage renders studio branding, projects, ACC badges, and invoices", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          client: { id: "c-1", name: "Budi", company: "KopiKita" },
          studioName: "Raka Studio",
          branding: { brandAccentColor: "#0EA5E9", hideSignoffBadge: true },
          projects: [
            {
              id: "proj-1",
              title: "Landing KopiKita",
              share_token: "tok-1",
              has_passcode: false,
              archived_at: null,
              latest_version: {
                id: "v2",
                label: "v2",
                status: "approved",
                approved_by_name: "Budi",
                approved_at: "2026-12-10T10:00:00Z",
              },
              approved_versions: [
                {
                  id: "v2",
                  label: "v2",
                  approved_by_name: "Budi",
                  approved_at: "2026-12-10T10:00:00Z",
                },
              ],
            },
          ],
          changeOrders: [
            {
              id: "co-1",
              project_id: "proj-1",
              title: "Halaman FAQ",
              amount_idr: 500000,
              status: "accepted",
              created_at: "2026-12-09T00:00:00Z",
            },
          ],
          paymentInvoices: [
            {
              id: "inv-1",
              project_id: "proj-1",
              title: "Pelunasan Final",
              amount_idr: 2500000,
              status: "pending_proof",
              payment_url: null,
              paid_at: null,
            },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      )
    );

    render(<ClientPortalPage />);
    await waitFor(() =>
      expect(screen.getByText("Portal Klien — Budi (KopiKita)")).toBeInTheDocument()
    );
    expect(screen.getByText("Landing KopiKita")).toBeInTheDocument();
    expect(screen.getByText(/ACC v2 oleh Budi/)).toBeInTheDocument();
    expect(screen.getByText("Menunggu Verifikasi")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Buka Ruang Review/ })).toHaveAttribute(
      "href",
      "/r/tok-1"
    );
  });
});
