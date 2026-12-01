import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import type * as ConfigModule from "@/lib/supabase/config";
import { createFakeAdmin, routeDb, type FakeAdmin } from "./helpers/fake-supabase";

const h = vi.hoisted(() => ({
  push: vi.fn(),
  refresh: vi.fn(),
  getUser: vi.fn(),
  updateUser: vi.fn(),
  serverClient: true as boolean | "throw",
  browserClient: true,
  adminConfigured: true,
  fake: null as unknown as FakeAdmin,
}));

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: h.push, refresh: h.refresh, replace: vi.fn() }),
}));
vi.mock("next/og", () => ({
  ImageResponse: class {
    constructor(
      public element: React.ReactElement,
      public init: unknown
    ) {}
  },
}));
vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: async () => {
    if (h.serverClient === "throw") throw new Error("cookies() outside request");
    return h.serverClient ? { auth: { getUser: h.getUser } } : null;
  },
}));
vi.mock("@/lib/supabase/client", () => ({
  createBrowserSupabaseClient: () =>
    h.browserClient ? { auth: { updateUser: h.updateUser } } : null,
}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminSupabaseClient: () => h.fake.client }));
vi.mock("@/lib/supabase/config", async (orig) => ({
  ...(await orig<typeof ConfigModule>()),
  isSupabaseAdminConfigured: () => h.adminConfigured,
}));

import LandingPage, { metadata as landingMeta } from "@/app/page";
import PrivacyPage, { metadata as privacyMeta } from "@/app/privasi/page";
import NotFoundPage from "@/app/not-found";
import GlobalErrorPage from "@/app/error";
import ResetPasswordPage from "@/app/reset-password/page";
import DashboardLayout, { metadata as dashMeta } from "@/app/dashboard/layout";
import DemoLayout from "@/app/demo/layout";
import LoginLayout from "@/app/login/layout";
import ResetLayout from "@/app/reset-password/layout";
import SettingsLayout from "@/app/settings/layout";
import ProjectLayout from "@/app/projects/[id]/layout";
import ReviewLayout, { generateMetadata } from "@/app/r/[token]/layout";
import OpenGraphImage, { alt, size } from "@/app/opengraph-image";
import { onRequestError } from "@/instrumentation";

beforeEach(() => {
  h.push.mockReset();
  h.refresh.mockReset();
  h.getUser.mockReset().mockResolvedValue({ data: { user: null } });
  h.updateUser.mockReset().mockResolvedValue({ error: null });
  h.serverClient = true;
  h.browserClient = true;
  h.adminConfigured = true;
  h.fake = createFakeAdmin();
});

describe("public pages", () => {
  it("landing: hero, demo link, login link and JSON-LD", () => {
    render(<LandingPage />);
    expect(screen.getAllByRole("heading").length).toBeGreaterThan(0);
    expect(screen.getAllByRole("link").some((a) => a.getAttribute("href") === "/demo")).toBe(true);
    expect(screen.getAllByRole("link").some((a) => a.getAttribute("href") === "/login")).toBe(true);
    const ld = document.querySelector('script[type="application/ld+json"]');
    expect(JSON.parse(ld!.textContent!)).toBeTruthy();
    expect(landingMeta.title).toBeTruthy();
  });

  it("privacy page links home and is indexable with a title", () => {
    render(<PrivacyPage />);
    expect(screen.getAllByRole("heading")[0]).toBeInTheDocument();
    expect(screen.getAllByRole("link").some((a) => a.getAttribute("href") === "/")).toBe(true);
    expect(privacyMeta.title).toBeTruthy();
  });

  it("not-found offers the dashboard only to a signed-in owner, without reading cookies on the server", () => {
    document.cookie = "sb-x-auth-token=; expires=Thu, 01 Jan 1970 00:00:00 GMT";
    const { unmount } = render(<NotFoundPage />);
    expect(screen.getByRole("link", { name: "Beranda" })).toHaveAttribute("href", "/");
    expect(screen.queryByRole("link", { name: "Buka Dashboard" })).toBeNull();
    expect(h.getUser).not.toHaveBeenCalled();
    unmount();

    document.cookie = "sb-abcd-auth-token=1";
    render(<NotFoundPage />);
    expect(screen.getByRole("link", { name: "Buka Dashboard" })).toHaveAttribute(
      "href",
      "/dashboard"
    );
    document.cookie = "sb-abcd-auth-token=; expires=Thu, 01 Jan 1970 00:00:00 GMT";
  });

  it("not-found falls back to signed-out actions when cookies cannot be read", () => {
    const spy = vi.spyOn(document, "cookie", "get").mockImplementation(() => {
      throw new Error("SecurityError");
    });
    render(<NotFoundPage />);
    expect(screen.queryByRole("link", { name: "Buka Dashboard" })).toBeNull();
    spy.mockRestore();
  });

  it("error page shows the digest reference and retries", () => {
    const reset = vi.fn();
    const { rerender } = render(
      <GlobalErrorPage error={Object.assign(new Error("x"), { digest: "abc123" })} reset={reset} />
    );
    expect(screen.getByText(/abc123/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
    expect(reset).toHaveBeenCalled();
    rerender(<GlobalErrorPage error={new Error("x")} reset={reset} />);
    expect(screen.queryByText(/Ref:/)).toBeNull();
  });
});

describe("layouts", () => {
  it.each([
    ["dashboard", DashboardLayout],
    ["demo", DemoLayout],
    ["login", LoginLayout],
    ["reset-password", ResetLayout],
    ["settings", SettingsLayout],
    ["project", ProjectLayout],
    ["review", ReviewLayout],
  ])("%s layout renders its children", (_n, Layout) => {
    render(
      <>
        {(Layout as (p: { children: React.ReactNode }) => React.ReactNode)({
          children: <p>isi</p>,
        })}
      </>
    );
    expect(screen.getByText("isi")).toBeInTheDocument();
  });

  it("private pages are noindex", () => {
    expect(dashMeta.robots).toMatchObject({ index: false });
  });
});

describe("review link metadata (WhatsApp preview)", () => {
  const meta = (token = "tok") => generateMetadata({ params: Promise.resolve({ token }) });

  it("generic noindex title when Supabase is not configured", async () => {
    h.adminConfigured = false;
    expect(await meta()).toEqual({
      title: "Ruang Review Klien — SignOff",
      robots: { index: false, follow: false },
    });
  });

  it("inactive title for an unknown token", async () => {
    expect((await meta()).title).toBe("Link Review Tidak Aktif — SignOff");
  });

  it("archived project never reveals its name", async () => {
    h.fake.setHandler(
      routeDb({
        projects: { data: { title: "Rahasia", owner_id: "o", archived_at: "2026-01-01" } },
      })
    );
    const m = await meta();
    expect(JSON.stringify(m)).not.toContain("Rahasia");
  });

  it("active project shows title and studio, never indexed", async () => {
    h.fake.setHandler(
      routeDb({
        projects: { data: { title: "KopiKita", owner_id: "o", archived_at: null } },
        profiles: { data: { studio_name: "Studio" } },
      })
    );
    const m = await meta();
    expect(m.title).toBe("Review Desain: KopiKita · Studio — SignOff");
    expect(m.robots).toEqual({ index: false, follow: false });

    h.fake.setHandler(
      routeDb({ projects: { data: { title: "KopiKita", owner_id: "o", archived_at: null } } })
    );
    expect((await meta()).title).toContain("KopiKita");
  });

  it("falls back safely when the lookup throws", async () => {
    h.fake.setHandler(() => {
      throw new Error("down");
    });
    expect((await meta()).title).toBe("Ruang Review Klien — SignOff");
  });
});

describe("reset password", () => {
  const fill = (v: string) =>
    fireEvent.change(document.querySelector('input[type="password"]')!, { target: { value: v } });
  const submit = async () =>
    act(async () => fireEvent.click(screen.getByRole("button", { name: /Simpan password baru/ })));

  it("needs at least 6 characters", async () => {
    render(<ResetPasswordPage />);
    fill("12345");
    await submit();
    expect(screen.getByRole("alert")).toHaveTextContent("minimal 6");
    expect(h.updateUser).not.toHaveBeenCalled();
  });

  it("saves and goes to the dashboard", async () => {
    render(<ResetPasswordPage />);
    fill("rahasia123");
    await submit();
    expect(h.updateUser).toHaveBeenCalledWith({ password: "rahasia123" });
    expect(h.push).toHaveBeenCalledWith("/dashboard");
  });

  it("shows Supabase errors and the unconfigured state", async () => {
    h.updateUser.mockResolvedValueOnce({ error: { message: "Link reset sudah kedaluwarsa" } });
    const { unmount } = render(<ResetPasswordPage />);
    fill("rahasia123");
    await submit();
    expect(screen.getByRole("alert")).toHaveTextContent("kedaluwarsa");
    expect(h.push).not.toHaveBeenCalled();
    unmount();

    h.browserClient = false;
    render(<ResetPasswordPage />);
    fill("rahasia123");
    await submit();
    expect(screen.getByRole("alert")).toHaveTextContent("belum dikonfigurasi");
  });
});

describe("server-only bits", () => {
  it("OG image is 1200x630 with the brand line", () => {
    const res = OpenGraphImage() as unknown as { element: React.ReactElement; init: unknown };
    expect(size).toEqual({ width: 1200, height: 630 });
    expect(alt).toContain("SignOff");
    expect(res.init).toEqual(size);
    render(res.element);
    expect(screen.getByText("Revisi terarah. ACC jelas. Bebas drama.")).toBeInTheDocument();
  });

  it("error reporting logs one JSON line with the route pattern, never the real path or headers", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await onRequestError(
      Object.assign(new Error("boom"), { digest: "d1" }),
      { path: "/r/SECRET-TOKEN", method: "GET", headers: { cookie: "sb=secret" } },
      {
        routerKind: "App Router",
        routePath: "/r/[token]",
        routeType: "render",
        renderSource: "react-server-components",
        revalidateReason: undefined,
        renderType: "dynamic",
      } as never
    );
    const line = spy.mock.calls[0][0] as string;
    const parsed = JSON.parse(line);
    expect(parsed).toMatchObject({
      event: "signoff_server_error",
      message: "boom",
      digest: "d1",
      routePath: "/r/[token]",
      method: "GET",
    });
    expect(line).not.toContain("SECRET-TOKEN");
    expect(line).not.toContain("sb=secret");

    await onRequestError("string error" as never, { path: "/", method: "POST", headers: {} }, {
      routerKind: "Pages Router",
      routePath: "/",
      routeType: "route",
    } as never);
    expect(JSON.parse(spy.mock.calls[1][0] as string).message).toBe("string error");
    spy.mockRestore();
  });
});
