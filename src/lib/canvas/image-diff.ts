/**
 * Browser-only zero-server-cost visual pixel diff helper (Phase 2.6).
 */

export const MAX_DIFF_ASPECT_DELTA = 0.05;
export const DEFAULT_PIXEL_THRESHOLD = 32;

export interface PixelDiffResult {
  changedPixels: number;
  totalPixels: number;
  mask: Uint8ClampedArray;
}

/**
 * Compares two equal-length RGBA buffers and builds an RGBA rose highlight mask for changed regions.
 */
export function computeDiffMask(
  beforeRgba: Uint8ClampedArray,
  afterRgba: Uint8ClampedArray,
  width: number,
  height: number,
  threshold = DEFAULT_PIXEL_THRESHOLD
): PixelDiffResult {
  const totalPixels = Math.max(0, width * height);
  const mask = new Uint8ClampedArray(totalPixels * 4);
  let changedPixels = 0;

  for (let i = 0; i < totalPixels; i++) {
    const idx = i * 4;
    if (idx + 3 >= beforeRgba.length || idx + 3 >= afterRgba.length) break;

    const dr = Math.abs(beforeRgba[idx] - afterRgba[idx]);
    const dg = Math.abs(beforeRgba[idx + 1] - afterRgba[idx + 1]);
    const db = Math.abs(beforeRgba[idx + 2] - afterRgba[idx + 2]);
    const da = Math.abs(beforeRgba[idx + 3] - afterRgba[idx + 3]);

    if (dr > threshold || dg > threshold || db > threshold || da > threshold) {
      changedPixels++;
      mask[idx] = 244; // #F43F5E rose highlight
      mask[idx + 1] = 63;
      mask[idx + 2] = 94;
      mask[idx + 3] = 140;
    }
  }

  return { changedPixels, totalPixels, mask };
}

export function areAspectRatiosCompatible(w1: number, h1: number, w2: number, h2: number): boolean {
  if (w1 <= 0 || h1 <= 0 || w2 <= 0 || h2 <= 0) return false;
  const r1 = w1 / h1;
  const r2 = w2 / h2;
  return Math.abs(r1 - r2) / Math.max(r1, r2) <= MAX_DIFF_ASPECT_DELTA;
}

export interface CanvasDiffStatus {
  status: "ready" | "size_mismatch" | "error";
  changedPixels: number;
  totalPixels: number;
}

/**
 * Downscales two loaded images onto offscreen canvases and paints changed regions onto `target`.
 */
export function renderVisualDiffToCanvas(
  beforeImg: HTMLImageElement,
  afterImg: HTMLImageElement,
  target: HTMLCanvasElement
): CanvasDiffStatus {
  const bw = beforeImg.naturalWidth || beforeImg.width;
  const bh = beforeImg.naturalHeight || beforeImg.height;
  const aw = afterImg.naturalWidth || afterImg.width;
  const ah = afterImg.naturalHeight || afterImg.height;

  if (!areAspectRatiosCompatible(bw, bh, aw, ah)) {
    return { status: "size_mismatch", changedPixels: 0, totalPixels: 0 };
  }

  const targetW = Math.min(360, Math.max(120, Math.min(bw, aw)));
  const targetH = Math.max(1, Math.round((targetW / aw) * ah));

  try {
    const offBefore = document.createElement("canvas");
    const offAfter = document.createElement("canvas");
    offBefore.width = offAfter.width = target.width = targetW;
    offBefore.height = offAfter.height = target.height = targetH;

    const ctxB = offBefore.getContext("2d");
    const ctxA = offAfter.getContext("2d");
    const ctxT = target.getContext("2d");
    if (!ctxB || !ctxA || !ctxT) {
      return { status: "error", changedPixels: 0, totalPixels: 0 };
    }

    ctxB.drawImage(beforeImg, 0, 0, targetW, targetH);
    ctxA.drawImage(afterImg, 0, 0, targetW, targetH);

    const dataB = ctxB.getImageData(0, 0, targetW, targetH).data;
    const dataA = ctxA.getImageData(0, 0, targetW, targetH).data;
    const diff = computeDiffMask(dataB, dataA, targetW, targetH);

    ctxT.clearRect(0, 0, targetW, targetH);
    const outImg = new ImageData(new Uint8ClampedArray(diff.mask), targetW, targetH);
    ctxT.putImageData(outImg, 0, 0);

    return {
      status: "ready",
      changedPixels: diff.changedPixels,
      totalPixels: diff.totalPixels,
    };
  } catch {
    return { status: "error", changedPixels: 0, totalPixels: 0 };
  }
}
