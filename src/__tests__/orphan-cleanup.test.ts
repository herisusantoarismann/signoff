// @vitest-environment node
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  remove: vi.fn(),
  tables: {} as Record<string, unknown[]>,
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminSupabaseClient: () => ({
    storage: { from: () => ({ list: mocks.list, remove: mocks.remove }) },
    from: (table: string) => ({
      select: async () => ({ data: mocks.tables[table] ?? [], error: null }),
    }),
  }),
}));

import { cleanupOrphanUploads } from "@/lib/upload/orphan-cleanup";
import { GET as cronGet } from "@/app/api/cron/cleanup-uploads/route";

const NOW = Date.parse("2026-11-30T12:00:00Z");
const OLD = "2026-11-28T12:00:00Z";
const FRESH = "2026-11-30T11:00:00Z";

describe("orphan upload cleanup", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.remove.mockResolvedValue({ error: null });
    mocks.tables = { projects: [{ id: "p1" }], design_versions: [{ id: "v-real" }] };
    mocks.list.mockImplementation(async (path: string) => {
      if (path === "projects/p1/versions") {
        return {
          data: [
            { name: "v-real", id: null },
            { name: "v-orphan", id: null },
          ],
        };
      }
      if (path === "projects/p1/versions/v-orphan") {
        return {
          data: [
            { name: "a.png", id: "1", created_at: OLD },
            { name: "b.png", id: "2", created_at: FRESH },
          ],
        };
      }
      return { data: [] };
    });
  });

  it("removes only old files in folders that have no version row", async () => {
    const res = await cleanupOrphanUploads(NOW);
    expect(res.removed).toBe(1);
    expect(mocks.remove).toHaveBeenCalledWith(["projects/p1/versions/v-orphan/a.png"]);
    // the real version's folder is never even listed
    expect(mocks.list).not.toHaveBeenCalledWith("projects/p1/versions/v-real", expect.anything());
  });

  it("enforces exact 24h boundary, ignores missing timestamps, and chunks >500 removals", async () => {
    const exactBoundary = new Date(NOW - 24 * 60 * 60 * 1000).toISOString();
    const justInsideGrace = new Date(NOW - 24 * 60 * 60 * 1000 + 1).toISOString();
    const manyFiles = Array.from({ length: 503 }, (_, i) => ({
      name: `f-${i}.png`,
      id: `id-${i}`,
      created_at: OLD,
    }));
    manyFiles.push(
      { name: "exact.png", id: "id-exact", created_at: exactBoundary },
      { name: "grace.png", id: "id-grace", created_at: justInsideGrace },
      { name: "no-ts.png", id: "id-nots", created_at: "" }
    );
    mocks.list.mockImplementation(async (path: string) => {
      if (path === "projects/p1/versions") return { data: [{ name: "v-orphan", id: null }] };
      if (path === "projects/p1/versions/v-orphan") return { data: manyFiles };
      return { data: [] };
    });

    const res = await cleanupOrphanUploads(NOW);
    expect(res.removed).toBe(504); // 503 old + exact boundary; grace & missing timestamp preserved
    expect(mocks.remove).toHaveBeenCalledTimes(2);
    expect(mocks.remove.mock.calls[0][0]).toHaveLength(500);
    expect(mocks.remove.mock.calls[1][0]).toHaveLength(4);
  });

  it("cron endpoint requires the CRON_SECRET bearer token", async () => {
    process.env.CRON_SECRET = "s3cret-value";
    const denied = await cronGet(new NextRequest("http://x/api/cron/cleanup-uploads"));
    expect(denied.status).toBe(401);
    const wrong = await cronGet(
      new NextRequest("http://x/api/cron/cleanup-uploads", {
        headers: { authorization: "Bearer nope-nope-nop" },
      })
    );
    expect(wrong.status).toBe(401);
    const ok = await cronGet(
      new NextRequest("http://x/api/cron/cleanup-uploads", {
        headers: { authorization: "Bearer s3cret-value" },
      })
    );
    expect(ok.status).toBe(200);
    delete process.env.CRON_SECRET;
    const disabled = await cronGet(new NextRequest("http://x/api/cron/cleanup-uploads"));
    expect(disabled.status).toBe(503);
  });
});
