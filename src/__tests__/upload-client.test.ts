import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  client: null as null | {
    storage: { from: () => { uploadToSignedUrl: ReturnType<typeof vi.fn> } };
  },
  upload: vi.fn(),
}));

vi.mock("@/lib/supabase/client", () => ({
  createBrowserSupabaseClient: () => mocks.client,
}));

import { uploadDesignVersion } from "@/lib/upload/upload-client";

const png = (name: string) =>
  new File([new Uint8Array([137, 80, 78, 71])], name, { type: "image/png" });

function jsonResponse(status: number, body: unknown) {
  return new Response(typeof body === "string" ? body : JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const uploadsFor = (n: number, withThumb = true) => ({
  versionId: "ver-1",
  uploads: Array.from({ length: n }, (_, i) => ({
    frameId: `f${i}`,
    path: `projects/p/versions/ver-1/f${i}.png`,
    token: `t${i}`,
    ...(withThumb
      ? { thumbPath: `projects/p/versions/ver-1/f${i}.thumb.webp`, thumbToken: `tt${i}` }
      : {}),
  })),
});

let fetchMock: ReturnType<typeof vi.fn>;
let toBlobType: string | null;

beforeEach(() => {
  mocks.upload.mockReset().mockResolvedValue({ data: {}, error: null });
  mocks.client = { storage: { from: () => ({ uploadToSignedUrl: mocks.upload }) } };
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  toBlobType = "image/webp";
  vi.stubGlobal(
    "createImageBitmap",
    vi.fn(async () => ({ width: 1280, height: 4000, close: vi.fn() }))
  );
  HTMLCanvasElement.prototype.getContext = vi.fn(() => ({ drawImage: vi.fn() })) as never;
  HTMLCanvasElement.prototype.toBlob = function (cb: BlobCallback) {
    cb(toBlobType ? new Blob(["x"], { type: toBlobType }) : null);
  };
});

afterEach(() => vi.unstubAllGlobals());

const input = (n: number) => ({
  notes: "Revisi warna",
  frames: Array.from({ length: n }, (_, i) => ({
    file: png(`home-${i}.png`),
    title: `Home ${i}`,
    width: 1280,
    height: 4000,
  })),
});

describe("uploadDesignVersion", () => {
  it("fails clearly when Supabase is not configured", async () => {
    mocks.client = null;
    await expect(uploadDesignVersion("p", input(1))).rejects.toThrow(/belum dikonfigurasi/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("asks for signed URLs, uploads each file plus thumbnail, then finalizes", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(200, uploadsFor(2)))
      .mockResolvedValueOnce(jsonResponse(201, { ok: true }));
    const progress: [number, number][] = [];
    await uploadDesignVersion("p", input(2), (d, t) => progress.push([d, t]));

    const [firstUrl, firstInit] = fetchMock.mock.calls[0];
    expect(firstUrl).toBe("/api/projects/p/versions/upload-urls");
    expect(JSON.parse(firstInit.body)).toEqual({
      files: [
        { type: "image/png", size: 4 },
        { type: "image/png", size: 4 },
      ],
    });
    expect(mocks.upload).toHaveBeenCalledTimes(4);
    expect(mocks.upload.mock.calls[1][3]).toEqual({ contentType: "image/webp" });
    expect(progress).toEqual([
      [0, 2],
      [1, 2],
      [2, 2],
    ]);

    const final = JSON.parse(fetchMock.mock.calls[1][1].body);
    expect(final.versionId).toBe("ver-1");
    expect(final.notes).toBe("Revisi warna");
    expect(final.frames[0]).toEqual({
      frameId: "f0",
      path: "projects/p/versions/ver-1/f0.png",
      thumbPath: "projects/p/versions/ver-1/f0.thumb.webp",
      title: "Home 0",
      width: 1280,
      height: 4000,
    });
  });

  it("caps the thumbnail height for tall screenshots", async () => {
    let drawn: number[] = [];
    let canvasSize: [number, number] = [0, 0];
    HTMLCanvasElement.prototype.getContext = vi.fn(function (this: HTMLCanvasElement) {
      return {
        drawImage: (_b: unknown, ...dims: number[]) => {
          drawn = dims;
          canvasSize = [this.width, this.height];
        },
      };
    }) as never;
    fetchMock
      .mockResolvedValueOnce(jsonResponse(200, uploadsFor(1)))
      .mockResolvedValueOnce(jsonResponse(201, {}));
    await uploadDesignVersion("p", input(1));
    expect(canvasSize).toEqual([320, 240]);
    expect(drawn).toEqual([0, 0, 320, 1000]);
  });

  it.each([
    ["the browser falls back to PNG", () => (toBlobType = "image/png")],
    ["toBlob yields nothing", () => (toBlobType = null)],
    [
      "there is no 2D context",
      () => (HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as never),
    ],
    [
      "the image cannot be decoded",
      () =>
        vi.stubGlobal(
          "createImageBitmap",
          vi.fn(async () => {
            throw new Error("bad");
          })
        ),
    ],
  ])("skips the thumbnail when %s", async (_name, arrange) => {
    arrange();
    fetchMock
      .mockResolvedValueOnce(jsonResponse(200, uploadsFor(1)))
      .mockResolvedValueOnce(jsonResponse(201, {}));
    await uploadDesignVersion("p", input(1));
    expect(mocks.upload).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).frames[0].thumbPath).toBeUndefined();
  });

  it("still finalizes without thumbnail when the thumbnail upload fails", async () => {
    mocks.upload
      .mockResolvedValueOnce({ data: {}, error: null })
      .mockResolvedValueOnce({ data: null, error: { message: "x" } });
    fetchMock
      .mockResolvedValueOnce(jsonResponse(200, uploadsFor(1)))
      .mockResolvedValueOnce(jsonResponse(201, {}));
    await uploadDesignVersion("p", input(1));
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).frames[0].thumbPath).toBeUndefined();
  });

  it("does not try thumbnails when the server offers no thumb token", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(200, uploadsFor(1, false)))
      .mockResolvedValueOnce(jsonResponse(201, {}));
    await uploadDesignVersion("p", input(1));
    expect(mocks.upload).toHaveBeenCalledTimes(1);
  });

  it("names the file that failed and does not finalize", async () => {
    mocks.upload.mockResolvedValueOnce({ data: null, error: { message: "413" } });
    fetchMock.mockResolvedValueOnce(jsonResponse(200, uploadsFor(1)));
    await expect(uploadDesignVersion("p", input(1))).rejects.toThrow(
      'Gagal mengunggah "home-0.png"'
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("marks an expired login with status 401", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(401, { error: "Unauthorized" }));
    await expect(uploadDesignVersion("p", input(1))).rejects.toMatchObject({
      status: 401,
      message: expect.stringMatching(/berakhir/),
    });
  });

  it("shows the server's message, or a generic one when the body is not JSON", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(400, { error: "Maksimal 30 frame." }));
    await expect(uploadDesignVersion("p", input(1))).rejects.toThrow("Maksimal 30 frame.");

    fetchMock.mockResolvedValueOnce(new Response("<html>502</html>", { status: 502 }));
    await expect(uploadDesignVersion("p", input(1))).rejects.toThrow("Upload gagal. Coba lagi.");
  });

  it("surfaces a finalize failure after files were uploaded", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(200, uploadsFor(1)))
      .mockResolvedValueOnce(jsonResponse(409, { error: "Versi bentrok." }));
    await expect(uploadDesignVersion("p", input(1))).rejects.toThrow("Versi bentrok.");
  });
});
