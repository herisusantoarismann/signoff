// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { createFakeAdmin, routeDb } from "./helpers/fake-supabase";

process.env.GUEST_SESSION_SECRET = "unit-test-guest-secret-0123456789";
let fake = createFakeAdmin();

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  createBrowserClient: vi.fn(),
  createServerClient: vi.fn(),
  cookieGet: vi.fn(),
  cookieGetAll: vi.fn(() => [{ name: "a", value: "1" }]),
  cookieSet: vi.fn(),
  getUser: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@supabase/supabase-js", () => ({ createClient: mocks.createClient }));
vi.mock("@supabase/ssr", () => ({
  createBrowserClient: mocks.createBrowserClient,
  createServerClient: mocks.createServerClient,
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: mocks.cookieGet, getAll: mocks.cookieGetAll, set: mocks.cookieSet }),
}));

import {
  getSupabaseAnonKey,
  getSupabaseUrl,
  isSupabaseAdminConfigured,
  isSupabaseConfigured,
} from "@/lib/supabase/config";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { broadcastReviewEvent } from "@/lib/supabase/broadcast";
import {
  deleteProjectStoragePrefix,
  handleApiError,
  requireOwnerProject,
} from "@/lib/supabase/http";
import { requireReviewContext } from "@/lib/supabase/review-http";
import {
  buildReviewBundle,
  getAuthenticatedOwner,
  getRequestIp,
  getReviewActor,
} from "@/lib/security/actor";
import { createGuestToken, guestCookieName } from "@/lib/security/guest-session";
import { sanitizeNextPath } from "@/lib/security/redirect";
import { PolicyError } from "@/lib/future/revision-policy";
import type { ProjectRecord } from "@/lib/domain/types";

const ENV_KEYS = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "SUPABASE_PUBLISHABLE_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
] as const;
const savedEnv: Record<string, string | undefined> = {};

function configure(opts: { admin?: boolean } = {}) {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://proj.supabase.test";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";
  if (opts.admin !== false) process.env.SUPABASE_SERVICE_ROLE_KEY = "service";
}

function serverClientWithUser(user: { id: string; email?: string | null } | null) {
  mocks.getUser.mockResolvedValue({ data: { user } });
  mocks.createServerClient.mockReturnValue({ auth: { getUser: mocks.getUser } });
}

const project: ProjectRecord = {
  id: "proj-1",
  owner_id: "owner-1",
  title: "KopiKita",
  client_name: "Budi",
  share_token: "tok-1",
  passcode_hash: "hash",
  contract_config: null,
  review_due_at: null,
  owner_last_viewed_at: null,
  archived_at: null,
  created_at: "2026-11-01T00:00:00Z",
} as unknown as ProjectRecord;

beforeEach(() => {
  for (const k of ENV_KEYS) {
    savedEnv[k] = process.env[k];
    delete process.env[k];
  }
  fake = createFakeAdmin();
  mocks.createClient.mockReset().mockReturnValue(fake.client);
  mocks.createBrowserClient.mockReset().mockReturnValue({ kind: "browser" });
  mocks.createServerClient.mockReset();
  mocks.cookieGet.mockReset();
  mocks.cookieSet.mockReset();
});

afterEach(() => {
  for (const k of ENV_KEYS) {
    if (savedEnv[k] === undefined) delete process.env[k];
    else process.env[k] = savedEnv[k];
  }
});

describe("supabase config", () => {
  it("is unconfigured with no env", () => {
    expect(getSupabaseUrl()).toBe("");
    expect(getSupabaseAnonKey()).toBe("");
    expect(isSupabaseConfigured()).toBe(false);
    expect(isSupabaseAdminConfigured()).toBe(false);
  });

  it("falls back to the server-side variable names", () => {
    process.env.SUPABASE_URL = "https://fallback.test";
    process.env.SUPABASE_PUBLISHABLE_KEY = "pub";
    expect(getSupabaseUrl()).toBe("https://fallback.test");
    expect(getSupabaseAnonKey()).toBe("pub");
    expect(isSupabaseConfigured()).toBe(true);
    expect(isSupabaseAdminConfigured()).toBe(false);
  });

  it("prefers NEXT_PUBLIC values and needs the service key for admin", () => {
    process.env.SUPABASE_URL = "https://fallback.test";
    configure();
    expect(getSupabaseUrl()).toBe("https://proj.supabase.test");
    expect(isSupabaseAdminConfigured()).toBe(true);
  });

  it("does not count the service key alone as configured", () => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service";
    expect(isSupabaseAdminConfigured()).toBe(false);
  });
});

describe("supabase clients", () => {
  it("admin client throws when credentials are missing", () => {
    configure({ admin: false });
    expect(() => createAdminSupabaseClient()).toThrow(/not configured/);
  });

  it("admin client never persists a session", () => {
    configure();
    createAdminSupabaseClient();
    expect(mocks.createClient).toHaveBeenCalledWith("https://proj.supabase.test", "service", {
      auth: { autoRefreshToken: false, persistSession: false },
    });
  });

  it("browser client is null without config and built with the anon key otherwise", () => {
    expect(createBrowserSupabaseClient()).toBeNull();
    configure();
    expect(createBrowserSupabaseClient()).toEqual({ kind: "browser" });
    expect(mocks.createBrowserClient).toHaveBeenCalledWith("https://proj.supabase.test", "anon");
  });

  it("server client is null without config", async () => {
    expect(await createServerSupabaseClient()).toBeNull();
  });

  it("server client reads and writes cookies, and swallows writes from Server Components", async () => {
    configure();
    mocks.createServerClient.mockImplementation((_u, _k, opts) => ({ opts }));
    const client = (await createServerSupabaseClient()) as unknown as {
      opts: { cookies: { getAll: () => unknown; setAll: (c: unknown[]) => void } };
    };
    expect(client.opts.cookies.getAll()).toEqual([{ name: "a", value: "1" }]);
    client.opts.cookies.setAll([{ name: "sb", value: "v", options: { path: "/" } }]);
    expect(mocks.cookieSet).toHaveBeenCalledWith("sb", "v", { path: "/" });

    mocks.cookieSet.mockImplementation(() => {
      throw new Error("read-only in RSC");
    });
    expect(() =>
      client.opts.cookies.setAll([{ name: "sb", value: "v", options: {} }])
    ).not.toThrow();
  });
});

describe("broadcastReviewEvent", () => {
  it("does nothing when admin is not configured", async () => {
    await broadcastReviewEvent("tok", "pin_created", { id: 1 });
    expect(mocks.createClient).not.toHaveBeenCalled();
  });

  it("uses httpSend on the review channel when available", async () => {
    configure();
    await broadcastReviewEvent("tok-9", "pin_updated", { id: "p" });
    expect(fake.channel).toHaveBeenCalledWith("review:tok-9");
    expect(fake.channelSend).toHaveBeenCalledWith("pin_updated", { id: "p" });
  });

  it("falls back to subscribe + send and always removes the channel", async () => {
    configure();
    const send = vi.fn(async () => "ok");
    const ch = { subscribe: (cb: (s: string) => void) => void cb("SUBSCRIBED"), send };
    fake.channel.mockReturnValueOnce(ch as never);
    await broadcastReviewEvent("tok", "comment_created", { a: 1 });
    expect(send).toHaveBeenCalledWith({
      type: "broadcast",
      event: "comment_created",
      payload: { a: 1 },
    });
    expect(fake.client.removeChannel).toHaveBeenCalledWith(ch);
  });

  it("gives up after a timeout when the channel never subscribes", async () => {
    vi.useFakeTimers();
    try {
      configure();
      fake.channel.mockReturnValueOnce({ subscribe: () => undefined } as never);
      const p = broadcastReviewEvent("tok", "version_created", {});
      await vi.advanceTimersByTimeAsync(1600);
      await expect(p).resolves.toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });

  it("never throws into the request when Realtime fails", async () => {
    configure();
    fake.channelSend.mockRejectedValueOnce(new Error("socket down"));
    await expect(broadcastReviewEvent("tok", "pin_deleted", {})).resolves.toBeUndefined();
  });
});

describe("handleApiError", () => {
  it("maps a PolicyError to its status and code", async () => {
    const res = handleApiError(new PolicyError("REVISION_LIMIT", "Batas revisi", 409));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "Batas revisi", code: "REVISION_LIMIT" });
  });

  it("hides unexpected error details from the browser", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const res = handleApiError(new Error('relation "secret_table" does not exist'));
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(JSON.stringify(body)).not.toContain("secret_table");
    spy.mockRestore();
  });
});

describe("getRequestIp", () => {
  const req = (h: Record<string, string>) => new NextRequest("https://x.test/", { headers: h });
  it("prefers platform headers over a forgeable x-forwarded-for", () => {
    expect(
      getRequestIp(
        req({ "x-forwarded-for": "6.6.6.6", "x-vercel-forwarded-for": "1.1.1.1, 2.2.2.2" })
      )
    ).toBe("1.1.1.1");
    expect(getRequestIp(req({ "x-real-ip": "3.3.3.3" }))).toBe("3.3.3.3");
  });
  it("falls back to x-forwarded-for, then unknown", () => {
    expect(getRequestIp(req({ "x-forwarded-for": " 4.4.4.4 , 5.5.5.5" }))).toBe("4.4.4.4");
    expect(getRequestIp(req({ "x-forwarded-for": "," }))).toBe("unknown");
    expect(getRequestIp(req({}))).toBe("unknown");
  });
});

describe("getAuthenticatedOwner", () => {
  it("returns null when Supabase is not configured", async () => {
    expect(await getAuthenticatedOwner()).toBeNull();
  });

  it("returns null with no signed-in user", async () => {
    configure();
    serverClientWithUser(null);
    expect(await getAuthenticatedOwner()).toBeNull();
  });

  it("returns the owner with their studio name", async () => {
    configure();
    serverClientWithUser({ id: "owner-1", email: "o@test.dev" });
    fake.setHandler(routeDb({ profiles: { data: { studio_name: "Studio Satu" } } }));
    expect(await getAuthenticatedOwner()).toEqual({
      id: "owner-1",
      email: "o@test.dev",
      studioName: "Studio Satu",
    });
  });

  it("tolerates a missing profile row and missing email", async () => {
    configure();
    serverClientWithUser({ id: "owner-1" });
    expect(await getAuthenticatedOwner()).toEqual({ id: "owner-1", email: null, studioName: null });
  });
});

describe("getReviewActor", () => {
  beforeEach(() => configure());

  it("treats the project owner as owner, naming them by studio, then email, then a default", async () => {
    serverClientWithUser({ id: "owner-1", email: "o@test.dev" });
    fake.setHandler(routeDb({ profiles: { data: { studio_name: "Studio" } } }));
    expect(await getReviewActor(project)).toEqual({
      role: "owner",
      name: "Studio",
      ownerId: "owner-1",
    });

    fake.setHandler(routeDb({}));
    expect((await getReviewActor(project))?.name).toBe("o@test.dev");

    serverClientWithUser({ id: "owner-1", email: null });
    expect((await getReviewActor(project))?.name).toBe("Desainer");
  });

  it("does not grant owner role to another signed-in designer", async () => {
    serverClientWithUser({ id: "someone-else", email: "x@test.dev" });
    mocks.cookieGet.mockReturnValue(undefined);
    expect(await getReviewActor(project)).toBeNull();
  });

  it("accepts a valid guest cookie for this project", async () => {
    serverClientWithUser(null);
    const token = await createGuestToken({
      projectId: "proj-1",
      shareToken: "tok-1",
      guestName: "Budi",
      guestId: "g-1",
    } as never);
    mocks.cookieGet.mockImplementation((name: string) =>
      name === guestCookieName("proj-1") ? { value: token } : undefined
    );
    expect(await getReviewActor(project)).toEqual({ role: "client", name: "Budi", guestId: "g-1" });
  });

  it("rejects a tampered cookie", async () => {
    serverClientWithUser(null);
    mocks.cookieGet.mockReturnValue({ value: "not-a-jwt" });
    expect(await getReviewActor(project)).toBeNull();
  });

  it("rejects a cookie minted for an old share token (after rotation)", async () => {
    serverClientWithUser(null);
    const token = await createGuestToken({
      projectId: "proj-1",
      shareToken: "tok-OLD",
      guestName: "Budi",
      guestId: "g-1",
    } as never);
    mocks.cookieGet.mockReturnValue({ value: token });
    expect(await getReviewActor(project)).toBeNull();
  });

  it("rejects a cookie minted for another project", async () => {
    serverClientWithUser(null);
    const token = await createGuestToken({
      projectId: "proj-2",
      shareToken: "tok-1",
      guestName: "Budi",
      guestId: "g-1",
    } as never);
    mocks.cookieGet.mockReturnValue({ value: token });
    expect(await getReviewActor(project)).toBeNull();
  });
});

describe("buildReviewBundle", () => {
  beforeEach(() => configure());

  const frames = [
    {
      id: "f1",
      version_id: "v1",
      image_path: "projects/p/versions/v1/f1.png",
      frame_meta: { thumb_path: "projects/p/versions/v1/f1.thumb.webp" },
    },
    {
      id: "f2",
      version_id: "v1",
      image_path: "projects/p/versions/v1/f2.png",
      frame_meta: { thumb_path: 42 },
    },
    { id: "f3", version_id: "v1", image_path: "projects/p/versions/v1/f3.png", frame_meta: null },
  ];
  const pins = [
    { id: "pin-sub", submitted_at: "2026-11-02T00:00:00Z", author_session_id: "g-other" },
    { id: "pin-mine", submitted_at: null, author_session_id: "g-1" },
    { id: "pin-theirs", submitted_at: null, author_session_id: "g-other" },
  ];
  const comments = [
    { id: "c1", pin_id: "pin-sub" },
    { id: "c2", pin_id: "pin-theirs" },
    { id: "c3", pin_id: "pin-mine" },
    { id: "c4", pin_id: "pin-sub" },
  ];

  function seed() {
    fake.setHandler(
      routeDb({
        profiles: { data: { studio_name: "Studio" } },
        design_versions: { data: [{ id: "v1" }] },
        design_frames: { data: frames },
        pins: { data: pins },
        pin_comments: { data: comments },
        project_activity: { data: [{ id: "a1" }] },
      })
    );
  }

  it("signs images and thumbnails, ignoring malformed thumb paths", async () => {
    seed();
    const bundle = await buildReviewBundle(project, {
      role: "client",
      name: "Budi",
      guestId: "g-1",
    });
    expect(fake.storageBucket.createSignedUrls).toHaveBeenCalledWith(
      [
        frames[0].image_path,
        frames[1].image_path,
        frames[2].image_path,
        "projects/p/versions/v1/f1.thumb.webp",
      ],
      3600
    );
    expect(bundle.frames[0].thumb_url).toBe(
      "https://signed.test/projects/p/versions/v1/f1.thumb.webp"
    );
    expect(bundle.frames[1].thumb_url).toBeUndefined();
    expect(bundle.frames[2].signed_url).toBe("https://signed.test/projects/p/versions/v1/f3.png");
  });

  it("shows a guest only their own drafts and only comments of visible pins", async () => {
    seed();
    const bundle = await buildReviewBundle(project, {
      role: "client",
      name: "Budi",
      guestId: "g-1",
    });
    expect(bundle.pins.map((p) => p.id)).toEqual(["pin-sub", "pin-mine"]);
    expect(bundle.pins[0].comments.map((c) => c.id)).toEqual(["c1", "c4"]);
    expect(bundle.pins[1].comments.map((c) => c.id)).toEqual(["c3"]);
    expect(JSON.stringify(bundle)).not.toContain("c2");
  });

  it("never shows client drafts to the owner", async () => {
    seed();
    const bundle = await buildReviewBundle(project, {
      role: "owner",
      name: "Studio",
      ownerId: "owner-1",
    });
    expect(bundle.pins.map((p) => p.id)).toEqual(["pin-sub"]);
  });

  it("never leaks the passcode hash and reports has_passcode instead", async () => {
    seed();
    const bundle = await buildReviewBundle(project, {
      role: "client",
      name: "Budi",
      guestId: "g-1",
    });
    expect(bundle.project.has_passcode).toBe(true);
    expect(JSON.stringify(bundle)).not.toContain("hash");
    expect(bundle.project.studio_name).toBe("Studio");
  });

  it("copes with an empty project and failed signing", async () => {
    fake.setHandler(routeDb({}));
    const empty = await buildReviewBundle(project, {
      role: "owner",
      name: "S",
      ownerId: "owner-1",
    });
    expect(empty).toMatchObject({ versions: [], frames: [], pins: [], activities: [] });
    expect(empty.project.studio_name).toBeNull();
    expect(fake.storageBucket.createSignedUrls).not.toHaveBeenCalled();

    seed();
    fake.storageBucket.createSignedUrls.mockResolvedValueOnce({
      data: null,
      error: { message: "x" },
    } as never);
    const unsigned = await buildReviewBundle(project, {
      role: "owner",
      name: "S",
      ownerId: "owner-1",
    });
    expect(unsigned.frames[0].signed_url).toBeUndefined();

    fake.storageBucket.createSignedUrls.mockResolvedValueOnce({
      data: [
        { path: frames[0].image_path, signedUrl: "" },
        { path: null, signedUrl: "u" },
      ],
      error: null,
    } as never);
    const partial = await buildReviewBundle(project, {
      role: "owner",
      name: "S",
      ownerId: "owner-1",
    });
    expect(partial.frames[0].signed_url).toBeUndefined();
  });
});

describe("requireOwnerProject / requireReviewContext", () => {
  beforeEach(() => configure());

  it("401 when signed out", async () => {
    serverClientWithUser(null);
    const r = await requireOwnerProject("proj-1");
    expect("response" in r && r.response.status).toBe(401);
  });

  it("404 when the project belongs to someone else", async () => {
    serverClientWithUser({ id: "owner-2" });
    fake.setHandler(routeDb({}));
    const r = await requireOwnerProject("proj-1");
    expect("response" in r && r.response.status).toBe(404);
    expect(fake.callsFor("projects")[0].filters).toEqual({ id: "proj-1", owner_id: "owner-2" });
  });

  it("returns owner and project when owned", async () => {
    serverClientWithUser({ id: "owner-1" });
    fake.setHandler(routeDb({ projects: { data: project } }));
    const r = await requireOwnerProject("proj-1");
    expect("project" in r && r.project.id).toBe("proj-1");
  });

  it("review context: 404 for unknown token, 401 without a session, ok with a guest", async () => {
    serverClientWithUser(null);
    fake.setHandler(routeDb({}));
    let r = await requireReviewContext("nope");
    expect("response" in r && r.response.status).toBe(404);

    fake.setHandler(routeDb({ projects: { data: project } }));
    mocks.cookieGet.mockReturnValue(undefined);
    r = await requireReviewContext("tok-1");
    expect("response" in r && r.response.status).toBe(401);

    const token = await createGuestToken({
      projectId: "proj-1",
      shareToken: "tok-1",
      guestName: "B",
      guestId: "g",
    } as never);
    mocks.cookieGet.mockReturnValue({ value: token });
    r = await requireReviewContext("tok-1");
    expect("actor" in r && r.actor.role).toBe("client");
  });
});

describe("deleteProjectStoragePrefix", () => {
  beforeEach(() => configure());

  it("removes referenced frames plus abandoned uploads, skipping stray files at the root", async () => {
    fake.setHandler(
      routeDb({ design_frames: { data: [{ image_path: "a.png" }, { image_path: "" }] } })
    );
    fake.storageBucket.list.mockImplementation((async (prefix: string) => {
      if (prefix === "projects/proj-1/versions")
        return {
          data: [
            { name: "v1", id: null },
            { name: "stray.png", id: "file" },
          ],
          error: null,
        };
      if (prefix === "projects/proj-1/versions/v1")
        return {
          data: [
            { name: "f.png", id: "1" },
            { name: "sub", id: null },
          ],
          error: null,
        };
      return { data: [], error: null };
    }) as never);
    await deleteProjectStoragePrefix("proj-1");
    expect(fake.storageBucket.remove).toHaveBeenCalledWith([
      "a.png",
      "projects/proj-1/versions/v1/f.png",
    ]);
  });

  it("removes in batches of 500", async () => {
    const many = Array.from({ length: 1001 }, (_, i) => ({ image_path: `p${i}.png` }));
    fake.setHandler(routeDb({ design_frames: { data: many } }));
    fake.storageBucket.list.mockResolvedValue({ data: null, error: null } as never);
    await deleteProjectStoragePrefix("proj-1");
    expect(
      fake.storageBucket.remove.mock.calls.map((c) => (c as unknown as [string[]])[0].length)
    ).toEqual([500, 500, 1]);
  });

  it("does not call remove when there is nothing, and surfaces Storage errors", async () => {
    fake.setHandler(routeDb({}));
    fake.storageBucket.list.mockResolvedValue({ data: [], error: null } as never);
    await deleteProjectStoragePrefix("proj-1");
    expect(fake.storageBucket.remove).not.toHaveBeenCalled();

    fake.setHandler(routeDb({ design_frames: { data: [{ image_path: "a.png" }] } }));
    fake.storageBucket.remove.mockResolvedValueOnce({
      data: null,
      error: { message: "quota" },
    } as never);
    await expect(deleteProjectStoragePrefix("proj-1")).rejects.toThrow(/quota/);
  });
});

describe("sanitizeNextPath edge cases", () => {
  it.each([
    ["", "/dashboard"],
    ["   ", "/dashboard"],
    ["dashboard", "/dashboard"],
    ["javascript:alert(1)", "/dashboard"],
    ["/\t/evil.com", "/dashboard"],
    ["  /settings  ", "/settings"],
    ["/projects/1/../2", "/projects/2"],
  ])("%j → %s", (input, expected) => {
    expect(sanitizeNextPath(input)).toBe(expected);
  });
});
