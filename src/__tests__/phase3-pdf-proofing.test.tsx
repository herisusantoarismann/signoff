import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";

const pdfMocks = vi.hoisted(() => ({
  getDocument: vi.fn(),
  workerSrc: "",
}));

vi.mock("pdfjs-dist", () => ({
  GlobalWorkerOptions: {
    get workerSrc() {
      return pdfMocks.workerSrc;
    },
    set workerSrc(val: string) {
      pdfMocks.workerSrc = val;
    },
  },
  getDocument: (...args: unknown[]) => pdfMocks.getDocument(...args),
}));

import {
  MAX_PDF_SOURCE_BYTES,
  PDF_WORKER_PUBLIC_PATH,
  isPdfFile,
  renderPdfToFrames,
} from "@/lib/upload/pdf-pages";
import { VersionUploadModal } from "@/components/molecules/VersionUploadModal";

const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

describe("Phase 3.1 Multi-Page PDF Proofing", () => {
  const origGetContext = HTMLCanvasElement.prototype.getContext;
  const origToBlob = HTMLCanvasElement.prototype.toBlob;
  const origCreateUrl = URL.createObjectURL;
  const origRevokeUrl = URL.revokeObjectURL;

  beforeEach(() => {
    vi.clearAllMocks();
    pdfMocks.workerSrc = "";

    URL.createObjectURL = vi.fn((f: Blob) => `blob:${(f as File).name ?? "item"}`);
    URL.revokeObjectURL = vi.fn();
    HTMLCanvasElement.prototype.getContext = vi.fn(() => ({})) as unknown as typeof origGetContext;
    HTMLCanvasElement.prototype.toBlob = vi.fn((cb: BlobCallback, type?: string) => {
      const blob = new Blob([PNG_BYTES], { type: type || "image/webp" });
      cb(blob);
    });
  });

  afterEach(() => {
    HTMLCanvasElement.prototype.getContext = origGetContext;
    HTMLCanvasElement.prototype.toBlob = origToBlob;
    URL.createObjectURL = origCreateUrl;
    URL.revokeObjectURL = origRevokeUrl;
  });

  it("renders multi-page PDF decks via lazy pdfjs-dist, sets workerSrc, and enforces max page slots", async () => {
    const cleanupSpy = vi.fn();
    const destroySpy = vi.fn(async () => {});
    pdfMocks.getDocument.mockReturnValue({
      promise: Promise.resolve({
        numPages: 4,
        getPage: vi.fn(async () => ({
          getViewport: ({ scale }: { scale: number }) => ({
            width: 800 * scale,
            height: 600 * scale,
          }),
          render: () => ({ promise: Promise.resolve() }),
          cleanup: cleanupSpy,
        })),
        destroy: destroySpy,
      }),
    });

    const pdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46]);
    const pdfFile = new File([pdfBytes], "deck-kopikita.pdf", { type: "application/pdf" });
    expect(isPdfFile(pdfFile)).toBe(true);

    const res = await renderPdfToFrames(pdfFile, 2);
    expect(pdfMocks.workerSrc).toBe(PDF_WORKER_PUBLIC_PATH);
    expect(res.totalPages).toBe(4);
    expect(res.truncatedCount).toBe(2);
    expect(res.frames).toHaveLength(2);
    expect(res.frames[0]).toMatchObject({
      title: "deck-kopikita — Hal 1",
      pageNumber: 1,
      totalPages: 4,
      sourceFileName: "deck-kopikita.pdf",
    });
    expect(cleanupSpy).toHaveBeenCalledTimes(2);
    expect(destroySpy).toHaveBeenCalledTimes(1);
  });

  it("rejects empty or oversized PDF files safely", async () => {
    const emptyPdf = new File([], "empty.pdf", { type: "application/pdf" });
    await expect(renderPdfToFrames(emptyPdf)).rejects.toThrow(/melebihi batas 25 MB/);

    const hugePdf = {
      name: "huge.pdf",
      type: "application/pdf",
      size: MAX_PDF_SOURCE_BYTES + 1,
    } as unknown as File;
    await expect(renderPdfToFrames(hugePdf)).rejects.toThrow(/melebihi batas 25 MB/);
  });

  it("VersionUploadModal rasterizes selected PDF files, tags PDF badges, and forwards mediaType + frameMeta", async () => {
    pdfMocks.getDocument.mockReturnValue({
      promise: Promise.resolve({
        numPages: 2,
        getPage: vi.fn(async () => ({
          getViewport: ({ scale }: { scale: number }) => ({
            width: 720 * scale,
            height: 1024 * scale,
          }),
          render: () => ({ promise: Promise.resolve() }),
          cleanup: vi.fn(),
        })),
        destroy: vi.fn(async () => {}),
      }),
    });

    const onSubmitUpload = vi.fn(async () => {});
    render(
      <VersionUploadModal
        open={true}
        nextVersionNumber={2}
        initialNotes="Deck v2"
        onSubmitUpload={onSubmitUpload}
        onClose={vi.fn()}
      />
    );

    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    expect(input.accept).toContain("application/pdf");

    const pdfFile = new File([new Uint8Array([0x25, 0x50, 0x44, 0x46])], "company-deck.pdf", {
      type: "application/pdf",
    });

    await act(async () => {
      fireEvent.change(input, { target: { files: [pdfFile] } });
    });

    expect(screen.getByText("PDF 1/2")).toBeInTheDocument();
    expect(screen.getByText("PDF 2/2")).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Simpan v2" }));
    });

    expect(onSubmitUpload).toHaveBeenCalledWith(
      expect.objectContaining({
        notes: "Deck v2",
        frames: expect.arrayContaining([
          expect.objectContaining({
            title: "company-deck — Hal 1",
            mediaType: "pdf_page",
            frameMeta: { pageNumber: 1, totalPages: 2, sourceFileName: "company-deck.pdf" },
          }),
        ]),
      })
    );
  });
});
