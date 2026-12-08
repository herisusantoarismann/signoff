"use client";

import { MAX_FRAMES_PER_VERSION, MAX_FRAME_BYTES } from "@/lib/upload/design-upload";

export const MAX_PDF_SOURCE_BYTES = 25 * 1024 * 1024;
export const PDF_WORKER_PUBLIC_PATH = "/pdf/pdf.worker.min.mjs";

export interface PdfRenderedFrame {
  file: File;
  title: string;
  width: number;
  height: number;
  pageNumber: number;
  totalPages: number;
  sourceFileName: string;
}

export interface PdfRenderResult {
  frames: PdfRenderedFrame[];
  totalPages: number;
  truncatedCount: number;
}

export function isPdfFile(file: Pick<File, "type" | "name">): boolean {
  return file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
}

function stripPdfExt(name: string): string {
  return name.replace(/\.pdf$/i, "").trim() || "Dokumen";
}

function encodeCanvasBlob(canvas: HTMLCanvasElement): Promise<{ blob: Blob; ext: string }> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (webp) => {
        if (webp && webp.type === "image/webp" && webp.size <= MAX_FRAME_BYTES) {
          resolve({ blob: webp, ext: "webp" });
          return;
        }
        canvas.toBlob(
          (png) => {
            if (!png) {
              reject(new Error("Gagal merender halaman PDF ke gambar."));
              return;
            }
            resolve({ blob: png, ext: "png" });
          },
          "image/png",
          0.92
        );
      },
      "image/webp",
      0.88
    );
  });
}

/**
 * Dynamically loads `pdfjs-dist` in the browser only when the user uploads a `.pdf` deck
 * so normal pages keep zero PDF bundle weight, then renders pages to WebP/PNG images.
 */
export async function renderPdfToFrames(
  file: File,
  maxPages: number = MAX_FRAMES_PER_VERSION,
  onProgress?: (page: number, total: number) => void
): Promise<PdfRenderResult> {
  if (file.size <= 0 || file.size > MAX_PDF_SOURCE_BYTES) {
    throw new Error(`Ukuran PDF "${file.name}" melebihi batas 25 MB.`);
  }

  const slotLimit = Math.max(1, Math.min(MAX_FRAMES_PER_VERSION, Math.floor(maxPages)));
  const pdfjsLib = await import("pdfjs-dist");
  if (pdfjsLib.GlobalWorkerOptions) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = PDF_WORKER_PUBLIC_PATH;
  }

  const buffer =
    typeof file.arrayBuffer === "function"
      ? await file.arrayBuffer()
      : await new Response(file).arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;

  try {
    const totalPages = pdf.numPages;
    if (totalPages <= 0) {
      throw new Error(`PDF "${file.name}" tidak memiliki halaman.`);
    }

    const renderCount = Math.min(totalPages, slotLimit);
    const truncatedCount = Math.max(0, totalPages - renderCount);
    const baseName = stripPdfExt(file.name);
    const frames: PdfRenderedFrame[] = [];

    for (let pageNumber = 1; pageNumber <= renderCount; pageNumber++) {
      onProgress?.(pageNumber, renderCount);
      const page = await pdf.getPage(pageNumber);
      try {
        const baseViewport = page.getViewport({ scale: 1 });
        const targetWidth = 1440;
        const scale = Math.min(2, Math.max(1, targetWidth / Math.max(1, baseViewport.width)));
        const viewport = page.getViewport({ scale });

        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(viewport.width));
        canvas.height = Math.max(1, Math.round(viewport.height));
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("Canvas 2D context tidak tersedia di browser ini.");

        await page.render({ canvas, canvasContext: ctx, viewport }).promise;
        const { blob, ext } = await encodeCanvasBlob(canvas);
        if (blob.size > MAX_FRAME_BYTES) {
          throw new Error(`Halaman ${pageNumber} dari "${file.name}" melebihi 10 MB.`);
        }

        const pageFile = new File([blob], `${baseName}-hal-${pageNumber}.${ext}`, {
          type: blob.type || (ext === "webp" ? "image/webp" : "image/png"),
        });

        frames.push({
          file: pageFile,
          title: `${baseName} — Hal ${pageNumber}`,
          width: canvas.width,
          height: canvas.height,
          pageNumber,
          totalPages,
          sourceFileName: file.name,
        });
      } finally {
        page.cleanup?.();
      }
    }

    return { frames, totalPages, truncatedCount };
  } finally {
    await (pdf as { destroy?: () => Promise<void> }).destroy?.();
  }
}
