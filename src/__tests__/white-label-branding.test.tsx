import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createFakeAdmin, routeDb, type FakeAdmin } from "./helpers/fake-supabase";
import {
  buildWhiteLabelBranding,
  normalizeCustomDomain,
  normalizeHexColor,
} from "@/lib/branding/white-label";
import { WhiteLabelBrandingCard } from "@/components/molecules/WhiteLabelBrandingCard";

const h = vi.hoisted(() => ({
  fake: null as unknown as FakeAdmin,
  owner: vi.fn(),
  upload: vi.fn(),
  createSignedUrl: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/security/actor", () => ({
  getAuthenticatedOwner: () => h.owner(),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminSupabaseClient: () => ({
    ...h.fake.client,
    storage: {
      from: () => ({
        upload: h.upload,
        createSignedUrl: h.createSignedUrl,
      }),
    },
  }),
}));

import { GET as brandingGet, PUT as brandingPut } from "@/app/api/account/branding/route";

const PNG_B64 = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]).toString(
  "base64"
);

describe("Custom White-Label Branding", () => {
  beforeEach(() => {
    h.fake = createFakeAdmin();
    h.owner.mockResolvedValue({ id: "owner-1", email: "raka@studio.id", studioName: "Studio" });
    h.upload.mockResolvedValue({ error: null });
    h.createSignedUrl.mockResolvedValue({
      data: { signedUrl: "https://signed.example.test/logo.png" },
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("normalizes hex accent colors and custom domains safely", () => {
    expect(normalizeHexColor("#0ea5e9")).toBe("#0EA5E9");
    expect(normalizeHexColor("not-hex")).toBeNull();
    expect(normalizeCustomDomain("https://Review.Studio-Kita.id/path")).toBe(
      "review.studio-kita.id"
    );
    expect(normalizeCustomDomain("javascript:alert(1)")).toBeNull();
    expect(buildWhiteLabelBranding(null)).toBeUndefined();
    expect(
      buildWhiteLabelBranding(
        { brand_accent_color: "#112233", hide_signoff_badge: true },
        "https://cdn.test/logo.png"
      )
    ).toEqual({
      brandLogoUrl: "https://cdn.test/logo.png",
      brandAccentColor: "#112233",
      customDomain: null,
      hideSignoffBadge: true,
    });
  });

  it("GET & PUT /api/account/branding validates color, domain, and PNG magic bytes", async () => {
    h.fake.setHandler(
      routeDb({
        profiles: {
          data: {
            brand_logo_path: "branding/owner-1/logo.png",
            brand_accent_color: "#0EA5E9",
            custom_domain: "review.studio.id",
            hide_signoff_badge: true,
          },
        },
      })
    );

    const badHex = await brandingPut(
      new NextRequest("http://x/api/account/branding", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ brandAccentColor: "red" }),
      })
    );
    expect(badHex.status).toBe(400);

    const badLogo = await brandingPut(
      new NextRequest("http://x/api/account/branding", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          logoBase64: `data:image/svg+xml;base64,${Buffer.from("<svg></svg>").toString("base64")}`,
        }),
      })
    );
    expect(badLogo.status).toBe(400);

    const okPut = await brandingPut(
      new NextRequest("http://x/api/account/branding", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          brandAccentColor: "#0EA5E9",
          customDomain: "https://review.studio.id/",
          hideSignoffBadge: true,
          logoBase64: `data:image/png;base64,${PNG_B64}`,
        }),
      })
    );
    expect(okPut.status).toBe(200);
    expect(h.upload).toHaveBeenCalledTimes(1);
    const json = await okPut.json();
    expect(json.branding).toEqual({
      brandLogoUrl: "https://signed.example.test/logo.png",
      brandAccentColor: "#0EA5E9",
      customDomain: "review.studio.id",
      hideSignoffBadge: true,
    });

    const okGet = await brandingGet();
    expect(okGet.status).toBe(200);
  });

  it("WhiteLabelBrandingCard loads lazily and saves settings cleanly", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            branding: {
              brandLogoUrl: null,
              brandAccentColor: "#141414",
              customDomain: "",
              hideSignoffBadge: false,
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            branding: {
              brandLogoUrl: null,
              brandAccentColor: "#2563EB",
              customDomain: "review.raka.id",
              hideSignoffBadge: true,
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      );

    render(<WhiteLabelBrandingCard />);
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Atur White-Label" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/account/branding"));

    fireEvent.change(screen.getByLabelText("Warna Aksen (#RRGGBB)"), {
      target: { value: "#2563EB" },
    });
    fireEvent.change(screen.getByLabelText("Custom Domain (CNAME ke Vercel)"), {
      target: { value: "review.raka.id" },
    });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Simpan White-Label" }));

    await waitFor(() =>
      expect(screen.getByText("Pengaturan white-label berhasil disimpan.")).toBeInTheDocument()
    );
  });
});
