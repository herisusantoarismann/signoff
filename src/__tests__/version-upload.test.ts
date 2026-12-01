// @vitest-environment node
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  framePath,
  sniffImageMime,
  thumbPath,
  validatePlannedUploads,
} from "@/lib/upload/design-upload";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
const WEBP = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);
const HTML = new TextEncoder().encode("<html><script>alert(1)</script>");

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  download: vi.fn(),
  remove: vi.fn(),
  createSignedUploadUrl: vi.fn(),
  db: vi.fn(),
  owner: vi.fn(),
  broadcast: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/broadcast", () => ({
  broadcastReviewEvent: (...a: unknown[]) => mocks.broadcast(...a),
}));
vi.mock("@/lib/security/actor", () => ({
  getAuthenticatedOwner: () => mocks.owner(),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminSupabaseClient: () => ({
    storage: {
      from: () => ({
        list: mocks.list,
        download: mocks.download,
        remove: mocks.remove,
        createSignedUploadUrl: mocks.createSignedUploadUrl,
      }),
    },
    from: (table: string) => {
      const state: { table: string; op: string; payload?: unknown } = { table, op: "select" };
      const chain: Record<string, unknown> = {
        select: () => chain,
        insert: (p: unknown) => ((state.op = "insert"), (state.payload = p), chain),
        delete: () => ((state.op = "delete"), chain),
        eq: () => chain,
        order: () => chain,
        limit: () => chain,
        maybeSingle: async () => mocks.db(state),
        single: async () => mocks.db(state),
        then: (res: (v: unknown) => void, rej: (e: unknown) => void) =>
          Promise.resolve(mocks.db(state)).then(res, rej),
      };
      return chain;
    },
  }),
}));

import { POST as finalizePost } from "@/app/api/projects/[id]/versions/route";
import { POST as uploadUrlsPost } from "@/app/api/projects/[id]/versions/upload-urls/route";

const PROJECT_ID = "11111111-1111-4111-8111-111111111111";
const VERSION_ID = "22222222-2222-4222-8222-222222222222";
const FRAME_ID = "33333333-3333-4333-8333-333333333333";
const project = { id: PROJECT_ID, owner_id: "owner-1", share_token: "tok", archived_at: null };

function jsonReq(url: string, body: unknown) {
  return new NextRequest(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

function blobOf(bytes: Uint8Array) {
  return new Blob([bytes.slice().buffer as ArrayBuffer]);
}

describe("design upload rules", () => {
  it("detects real image types from bytes, not labels", () => {
    expect(sniffImageMime(PNG)).toBe("image/png");
    expect(sniffImageMime(JPEG)).toBe("image/jpeg");
    expect(sniffImageMime(WEBP)).toBe("image/webp");
    expect(sniffImageMime(HTML)).toBeNull();
  });

  it("validates planned files: type, size, count", () => {
    expect(validatePlannedUploads([{ type: "image/png", size: 1000 }])).toBeNull();
    expect(validatePlannedUploads([])).toMatch(/Minimal 1/);
    expect(validatePlannedUploads([{ type: "image/svg+xml", size: 10 }])).toMatch(/tidak didukung/);
    expect(validatePlannedUploads([{ type: "image/png", size: 11 * 1024 * 1024 }])).toMatch(
      /10 MB/
    );
    expect(
      validatePlannedUploads(Array.from({ length: 31 }, () => ({ type: "image/png", size: 1 })))
    ).toMatch(/Maksimal 30/);
  });
});

describe("version upload API (direct-to-Storage)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.db.mockReset();
    mocks.owner.mockResolvedValue({ id: "owner-1", email: "raka@studio.id", studioName: "Studio" });
    mocks.remove.mockResolvedValue({ error: null });
    mocks.broadcast.mockResolvedValue(undefined);
  });

  it("issues one signed upload URL per valid file, under this project's folder", async () => {
    mocks.db.mockResolvedValueOnce({ data: project });
    mocks.createSignedUploadUrl.mockResolvedValue({ data: { token: "t" }, error: null });
    const res = await uploadUrlsPost(
      jsonReq("http://x/api", {
        files: [
          { type: "image/png", size: 5 * 1024 * 1024 },
          { type: "image/jpeg", size: 10 },
        ],
      }),
      { params: Promise.resolve({ id: PROJECT_ID }) }
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.uploads).toHaveLength(2);
    expect(body.uploads[0].path).toBe(
      framePath(PROJECT_ID, body.versionId, body.uploads[0].frameId, "png")
    );
    expect(body.uploads[1].path.endsWith(".jpg")).toBe(true);
  });

  it("rejects a file whose bytes are not an image even if labelled .png, and removes the upload", async () => {
    const path = framePath(PROJECT_ID, VERSION_ID, FRAME_ID, "png");
    mocks.db.mockResolvedValueOnce({ data: project });
    mocks.list.mockResolvedValue({
      data: [{ name: `${FRAME_ID}.png`, id: "o1", metadata: { size: 40 } }],
      error: null,
    });
    mocks.download.mockResolvedValue({ data: blobOf(HTML), error: null });
    const res = await finalizePost(
      jsonReq("http://x/api", { versionId: VERSION_ID, frames: [{ frameId: FRAME_ID, path }] }),
      { params: Promise.resolve({ id: PROJECT_ID }) }
    );
    expect(res.status).toBe(400);
    expect(mocks.remove).toHaveBeenCalledWith([path]);
    expect(mocks.db).toHaveBeenCalledTimes(1); // nothing recorded
  });

  it("rejects paths outside the issued project/version folder", async () => {
    mocks.db.mockResolvedValueOnce({ data: project });
    const res = await finalizePost(
      jsonReq("http://x/api", {
        versionId: VERSION_ID,
        frames: [
          {
            frameId: FRAME_ID,
            path: `projects/other-project/versions/${VERSION_ID}/${FRAME_ID}.png`,
          },
        ],
      }),
      { params: Promise.resolve({ id: PROJECT_ID }) }
    );
    expect(res.status).toBe(400);
    expect(mocks.list).not.toHaveBeenCalled();
  });

  it("rejects when an object was never uploaded", async () => {
    const path = framePath(PROJECT_ID, VERSION_ID, FRAME_ID, "png");
    mocks.db.mockResolvedValueOnce({ data: project });
    mocks.list.mockResolvedValue({ data: [], error: null });
    const res = await finalizePost(
      jsonReq("http://x/api", { versionId: VERSION_ID, frames: [{ frameId: FRAME_ID, path }] }),
      { params: Promise.resolve({ id: PROJECT_ID }) }
    );
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/belum selesai diunggah/);
  });

  it("records the version when every object checks out", async () => {
    const path = framePath(PROJECT_ID, VERSION_ID, FRAME_ID, "png");
    mocks.list.mockResolvedValue({
      data: [{ name: `${FRAME_ID}.png`, id: "o1", metadata: { size: 2048 } }],
      error: null,
    });
    mocks.download.mockResolvedValue({ data: blobOf(PNG), error: null });
    mocks.db
      .mockResolvedValueOnce({ data: project }) // owner project check
      .mockResolvedValueOnce({ data: [{ version_number: 1 }] }) // latest version number
      .mockResolvedValueOnce({ data: { id: VERSION_ID, label: "v2" }, error: null }) // version insert
      .mockResolvedValueOnce({ data: [{ id: FRAME_ID }], error: null }) // frames insert
      .mockResolvedValueOnce({ data: null, error: null }); // activity
    const res = await finalizePost(
      jsonReq("http://x/api", {
        versionId: VERSION_ID,
        notes: "Yang sudah diperbaiki",
        frames: [{ frameId: FRAME_ID, path, title: "01 - Hero", width: 1440, height: 3200 }],
      }),
      { params: Promise.resolve({ id: PROJECT_ID }) }
    );
    expect(res.status).toBe(201);
    const versionInsert = mocks.db.mock.calls.find(
      ([s]) => s.table === "design_versions" && s.op === "insert"
    );
    expect(versionInsert?.[0].payload).toMatchObject({
      id: VERSION_ID,
      version_number: 2,
      label: "v2",
    });
    expect(mocks.broadcast).toHaveBeenCalledWith("tok", "version_created", expect.any(Object));
  });

  it("keeps a valid WebP thumbnail in frame_meta and drops a fake one without failing the upload", async () => {
    const frameB = "44444444-4444-4444-8444-444444444444";
    const pathA = framePath(PROJECT_ID, VERSION_ID, FRAME_ID, "png");
    const pathB = framePath(PROJECT_ID, VERSION_ID, frameB, "png");
    const thumbA = thumbPath(PROJECT_ID, VERSION_ID, FRAME_ID);
    const thumbB = thumbPath(PROJECT_ID, VERSION_ID, frameB);
    mocks.list.mockResolvedValue({
      data: [
        { name: `${FRAME_ID}.png`, id: "o1", metadata: { size: 2048 } },
        { name: `${frameB}.png`, id: "o2", metadata: { size: 2048 } },
        { name: `${FRAME_ID}.thumb.webp`, id: "t1", metadata: { size: 9000 } },
        { name: `${frameB}.thumb.webp`, id: "t2", metadata: { size: 9000 } },
      ],
      error: null,
    });
    mocks.download.mockImplementation(async (p: string) => ({
      data: blobOf(p === thumbA ? WEBP : p === thumbB ? HTML : PNG),
      error: null,
    }));
    mocks.db
      .mockResolvedValueOnce({ data: project })
      .mockResolvedValueOnce({ data: [] })
      .mockResolvedValueOnce({ data: { id: VERSION_ID, label: "v1" }, error: null })
      .mockResolvedValueOnce({ data: [{ id: FRAME_ID }, { id: frameB }], error: null })
      .mockResolvedValueOnce({ data: null, error: null });

    const res = await finalizePost(
      jsonReq("http://x/api", {
        versionId: VERSION_ID,
        frames: [
          { frameId: FRAME_ID, path: pathA, thumbPath: thumbA },
          { frameId: frameB, path: pathB, thumbPath: thumbB },
        ],
      }),
      { params: Promise.resolve({ id: PROJECT_ID }) }
    );
    expect(res.status).toBe(201);
    const framesInsert = mocks.db.mock.calls.find(
      ([s]) => s.table === "design_frames" && s.op === "insert"
    );
    const rows = framesInsert?.[0].payload as { id: string; frame_meta: unknown }[];
    expect(rows.find((r) => r.id === FRAME_ID)?.frame_meta).toEqual({ thumb_path: thumbA });
    expect(rows.find((r) => r.id === frameB)?.frame_meta).toBeNull();
    expect(mocks.remove).toHaveBeenCalledWith([thumbB]);
  });

  it("blocks unauthenticated (401) and archived projects (409) in upload-urls & finalize", async () => {
    mocks.owner.mockResolvedValueOnce(null);
    const unauth = await uploadUrlsPost(
      jsonReq("http://x/api", { files: [{ type: "image/png", size: 100 }] }),
      { params: Promise.resolve({ id: PROJECT_ID }) }
    );
    expect(unauth.status).toBe(401);

    mocks.db.mockResolvedValueOnce({ data: { ...project, archived_at: "2026-11-30T00:00:00Z" } });
    const archUrls = await uploadUrlsPost(
      jsonReq("http://x/api", { files: [{ type: "image/png", size: 100 }] }),
      { params: Promise.resolve({ id: PROJECT_ID }) }
    );
    expect(archUrls.status).toBe(409);

    mocks.db.mockResolvedValueOnce({ data: { ...project, archived_at: "2026-11-30T00:00:00Z" } });
    const archFinalize = await finalizePost(
      jsonReq("http://x/api", {
        versionId: VERSION_ID,
        frames: [{ frameId: FRAME_ID, path: framePath(PROJECT_ID, VERSION_ID, FRAME_ID, "png") }],
      }),
      { params: Promise.resolve({ id: PROJECT_ID }) }
    );
    expect(archFinalize.status).toBe(409);
  });

  it("rejects duplicate frameIds, zero-byte files, and cleans up storage + version row if frame insert fails", async () => {
    const path = framePath(PROJECT_ID, VERSION_ID, FRAME_ID, "png");

    // Duplicate frameIds
    mocks.db.mockResolvedValueOnce({ data: project });
    const dupRes = await finalizePost(
      jsonReq("http://x/api", {
        versionId: VERSION_ID,
        frames: [
          { frameId: FRAME_ID, path },
          { frameId: FRAME_ID, path },
        ],
      }),
      { params: Promise.resolve({ id: PROJECT_ID }) }
    );
    expect(dupRes.status).toBe(400);
    expect(mocks.remove).toHaveBeenCalledWith([path, path]);

    // Zero-byte Storage object
    mocks.remove.mockClear();
    mocks.db.mockResolvedValueOnce({ data: project });
    mocks.list.mockResolvedValueOnce({
      data: [{ name: `${FRAME_ID}.png`, id: "o1", metadata: { size: 0 } }],
      error: null,
    });
    const zeroRes = await finalizePost(
      jsonReq("http://x/api", { versionId: VERSION_ID, frames: [{ frameId: FRAME_ID, path }] }),
      { params: Promise.resolve({ id: PROJECT_ID }) }
    );
    expect(zeroRes.status).toBe(400);
    expect(mocks.remove).toHaveBeenCalledWith([path]);

    // DB frame insert fails -> rolls back design_versions row + removes storage objects
    mocks.remove.mockClear();
    mocks.list.mockResolvedValueOnce({
      data: [{ name: `${FRAME_ID}.png`, id: "o1", metadata: { size: 1024 } }],
      error: null,
    });
    mocks.download.mockResolvedValueOnce({ data: blobOf(PNG), error: null });
    mocks.db
      .mockResolvedValueOnce({ data: project })
      .mockResolvedValueOnce({ data: [{ version_number: 1 }] })
      .mockResolvedValueOnce({ data: { id: VERSION_ID, label: "v2" }, error: null })
      .mockResolvedValueOnce({ data: null, error: { message: "db error" } }) // frames insert fails
      .mockResolvedValueOnce({ data: null, error: null }); // delete rollback
    const rollbackRes = await finalizePost(
      jsonReq("http://x/api", { versionId: VERSION_ID, frames: [{ frameId: FRAME_ID, path }] }),
      { params: Promise.resolve({ id: PROJECT_ID }) }
    );
    expect(rollbackRes.status).toBe(500);
    const versionRollbackDelete = mocks.db.mock.calls.find(
      ([s]) => s.table === "design_versions" && s.op === "delete"
    );
    expect(versionRollbackDelete).toBeTruthy();
    expect(mocks.remove).toHaveBeenCalledWith([path]);
  });
});
