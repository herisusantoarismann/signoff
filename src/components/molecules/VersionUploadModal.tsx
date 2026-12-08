"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Trash2, UploadCloud } from "lucide-react";
import { InlineError } from "@/components/atoms/InlineError";
import type { VersionUploadInput } from "@/lib/upload/upload-client";
import type { VersionMode } from "@/lib/domain/types";
import { formatTimecode } from "@/lib/canvas/timecode";
import { isPdfFile, renderPdfToFrames } from "@/lib/upload/pdf-pages";
import {
  ALLOWED_UPLOAD_MIME,
  ALLOWED_VIDEO_MIME,
  MAX_FRAMES_PER_VERSION,
  MAX_FRAME_BYTES,
} from "@/lib/upload/design-upload";
import { useFocusTrap } from "@/lib/a11y/use-focus-trap";

const ACCEPTED_TYPES = new Set([
  ...Object.keys(ALLOWED_UPLOAD_MIME),
  ...Object.keys(ALLOWED_VIDEO_MIME),
]);
const VIDEO_TYPES = new Set(Object.keys(ALLOWED_VIDEO_MIME));
const MAX_BYTES = MAX_FRAME_BYTES;

interface QueuedFrame {
  id: string;
  file: File;
  title: string;
  previewUrl: string;
  width: number;
  height: number;
  mediaType?: "image" | "pdf_page" | "video";
  frameMeta?: Record<string, unknown>;
}

interface VersionUploadModalProps {
  open: boolean;
  nextVersionNumber: number;
  initialNotes: string;
  onSubmitUpload: (input: VersionUploadInput) => Promise<void>;
  onClose: () => void;
}

function readImageDimensions(url: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () =>
      resolve({ width: img.naturalWidth || 1280, height: img.naturalHeight || 800 });
    img.onerror = () => resolve({ width: 1280, height: 800 });
    img.src = url;
  });
}

function readVideoMetadata(
  url: string
): Promise<{ width: number; height: number; durationMs: number }> {
  return new Promise((resolve) => {
    const video = document.createElement("video");
    video.preload = "metadata";
    video.onloadedmetadata = () =>
      resolve({
        width: video.videoWidth || 1280,
        height: video.videoHeight || 720,
        durationMs: Number.isFinite(video.duration) ? Math.round(video.duration * 1000) : 0,
      });
    video.onerror = () => resolve({ width: 1280, height: 720, durationMs: 0 });
    video.src = url;
  });
}

export function VersionUploadModal({
  open,
  nextVersionNumber,
  initialNotes,
  onSubmitUpload,
  onClose,
}: VersionUploadModalProps) {
  const [frames, setFrames] = useState<QueuedFrame[]>([]);
  const [notes, setNotes] = useState(initialNotes);
  const [versionMode, setVersionMode] = useState<VersionMode>("standard");
  const [warnings, setWarnings] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [renderingPdfStatus, setRenderingPdfStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const framesRef = useRef<QueuedFrame[]>([]);
  framesRef.current = frames;

  // Revoke any remaining blob preview URLs when the modal unmounts.
  useEffect(() => {
    return () => {
      framesRef.current.forEach((f) => URL.revokeObjectURL(f.previewUrl));
    };
  }, []);

  useEffect(() => {
    if (open) {
      setNotes(initialNotes);
      setVersionMode("standard");
      setWarnings([]);
      setRenderingPdfStatus(null);
      setError(null);
    }
  }, [open, initialNotes]);

  const addFiles = useCallback(async (fileList: FileList | File[]) => {
    const nextWarnings: string[] = [];
    const added: QueuedFrame[] = [];
    const currentCount = framesRef.current.length;

    for (const file of Array.from(fileList)) {
      if (isPdfFile(file)) {
        const remaining = MAX_FRAMES_PER_VERSION - (currentCount + added.length);
        if (remaining <= 0) {
          nextWarnings.push(
            `Maksimal ${MAX_FRAMES_PER_VERSION} frame per versi. "${file.name}" tidak ditambahkan.`
          );
          continue;
        }
        try {
          setRenderingPdfStatus(`Merender PDF "${file.name}"...`);
          const res = await renderPdfToFrames(file, remaining, (p, total) => {
            setRenderingPdfStatus(`Merender PDF "${file.name}" (${p}/${total})...`);
          });
          res.frames.forEach((pf) => {
            const previewUrl = URL.createObjectURL(pf.file);
            added.push({
              id: `q-pdf-${Date.now()}-${pf.pageNumber}-${Math.random().toString(36).slice(2, 6)}`,
              file: pf.file,
              title: pf.title,
              previewUrl,
              width: pf.width,
              height: pf.height,
              mediaType: "pdf_page",
              frameMeta: {
                pageNumber: pf.pageNumber,
                totalPages: pf.totalPages,
                sourceFileName: pf.sourceFileName,
              },
            });
          });
          if (res.truncatedCount > 0) {
            nextWarnings.push(
              `PDF "${file.name}" memiliki ${res.totalPages} halaman; ${res.truncatedCount} halaman terakhir dilewati karena batas ${MAX_FRAMES_PER_VERSION} frame.`
            );
          }
        } catch (err) {
          nextWarnings.push(
            err instanceof Error ? err.message : `Gagal memproses PDF "${file.name}".`
          );
        } finally {
          setRenderingPdfStatus(null);
        }
        continue;
      }

      if (!ACCEPTED_TYPES.has(file.type)) {
        nextWarnings.push(`"${file.name}" ditolak. Gunakan PNG, JPG, WebP, atau PDF.`);
        continue;
      }
      if (file.size > MAX_BYTES) {
        nextWarnings.push(`"${file.name}" melebihi batas 10 MB.`);
        continue;
      }
      if (currentCount + added.length >= MAX_FRAMES_PER_VERSION) {
        nextWarnings.push(
          `Maksimal ${MAX_FRAMES_PER_VERSION} frame per versi. "${file.name}" tidak ditambahkan.`
        );
        continue;
      }
      const previewUrl = URL.createObjectURL(file);
      const isVideo = VIDEO_TYPES.has(file.type);
      const baseTitle =
        file.name.replace(/\.[^.]+$/, "") || `Frame ${currentCount + added.length + 1}`;
      if (isVideo) {
        const meta = await readVideoMetadata(previewUrl);
        added.push({
          id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          file,
          title: baseTitle,
          previewUrl,
          width: meta.width,
          height: meta.height,
          mediaType: "video",
          frameMeta: { durationMs: meta.durationMs },
        });
      } else {
        const dims = await readImageDimensions(previewUrl);
        added.push({
          id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          file,
          title: baseTitle,
          previewUrl,
          width: dims.width,
          height: dims.height,
        });
      }
    }

    setWarnings(nextWarnings);
    if (added.length > 0) {
      // Two quick drops can both pass the count check while images load; keep the cap anyway.
      setFrames((prev) => {
        const merged = [...prev, ...added];
        merged.slice(MAX_FRAMES_PER_VERSION).forEach((f) => URL.revokeObjectURL(f.previewUrl));
        return merged.slice(0, MAX_FRAMES_PER_VERSION);
      });
    }
  }, []);

  const addFilesRef = useRef(addFiles);
  addFilesRef.current = addFiles;

  useEffect(() => {
    if (!open) return;
    function onPaste(e: ClipboardEvent) {
      const items = e.clipboardData?.items;
      if (!items) return;
      const pastedImages: File[] = [];
      for (const item of Array.from(items)) {
        if (item.type.startsWith("image/")) {
          const f = item.getAsFile();
          if (f) pastedImages.push(f);
        }
      }
      if (pastedImages.length === 0) {
        setWarnings(["Clipboard tidak berisi gambar (hanya mendukung screenshot/gambar)."]);
        return;
      }
      void addFilesRef.current(pastedImages);
    }
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [open]);

  // Esc closes, except mid-upload (closing then would hide the progress and the error).
  const trapRef = useFocusTrap<HTMLFormElement>(open, uploading ? undefined : onClose);
  if (!open) return null;

  function moveFrame(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= frames.length) return;
    setFrames((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (frames.length === 0 || uploading) return;
    setError(null);
    setUploading(true);
    try {
      await onSubmitUpload({
        notes: notes.trim(),
        ...(frames.length >= 2 && versionMode !== "standard" ? { versionMode } : {}),
        frames: frames.map((fr) => ({
          file: fr.file,
          title: fr.title.trim() || "Frame",
          width: fr.width,
          height: fr.height,
          ...(fr.mediaType ? { mediaType: fr.mediaType } : {}),
          ...(fr.frameMeta ? { frameMeta: fr.frameMeta } : {}),
        })),
      });
      frames.forEach((f) => URL.revokeObjectURL(f.previewUrl));
      setFrames([]);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Upload gagal. File tetap tersimpan untuk dicoba ulang."
      );
    } finally {
      setUploading(false);
    }
  }

  const titleCounts = new Map<string, number>();
  frames.forEach((f) => {
    const key = f.title.trim().toLowerCase();
    titleCounts.set(key, (titleCounts.get(key) ?? 0) + 1);
  });
  const hasDupTitles = Array.from(titleCounts.values()).some((c) => c > 1);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4"
      onClick={() => {
        if (!uploading) onClose();
      }}
    >
      <form
        role="dialog"
        ref={trapRef}
        tabIndex={-1}
        aria-modal="true"
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-lg border border-[#C9C9C0] bg-white p-5 text-[#141414] shadow-xl"
      >
        <h2 className="text-base font-bold">
          Upload versi baru (<span className="font-mono-data">v{nextVersionNumber}</span>)
        </h2>
        <p className="mt-1 text-xs text-[#52524E]">
          Seret file <span className="font-mono-data">PNG/JPG/WebP</span> (maks 10 MB) atau{" "}
          <span className="font-mono-data">PDF</span> multi-halaman (maks 25 MB), pilih file, atau
          tekan <span className="font-mono-data">Ctrl+V</span> dari clipboard.
        </p>

        <label
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (e.dataTransfer.files.length > 0) {
              void addFiles(e.dataTransfer.files);
            }
          }}
          className="mt-3 flex cursor-pointer flex-col items-center justify-center rounded-md border-2 border-dashed border-[#C9C9C0] bg-[#FAFAF8] p-6 text-center hover:border-[#141414]"
        >
          <UploadCloud className="mb-2 h-6 w-6 text-[#52524E]" />
          <span className="text-sm font-semibold">Klik pilih gambar atau seret ke sini</span>
          <span className="mt-0.5 text-xs text-[#787872]">
            Mendukung PDF multi-halaman, klip video MP4/WebM &amp; Ctrl+V screenshot
          </span>
          <input
            type="file"
            multiple
            accept="image/png,image/jpeg,image/webp,application/pdf,.pdf,video/mp4,video/webm"
            className="hidden"
            onChange={(e) => {
              if (e.target.files) void addFiles(e.target.files);
            }}
          />
        </label>

        {renderingPdfStatus && (
          <p
            role="status"
            className="mt-2 rounded border border-[#C9C9C0] bg-[#FAFAF8] px-3 py-2 text-xs font-medium text-[#141414]"
          >
            {renderingPdfStatus}
          </p>
        )}

        {warnings.length > 0 && (
          <div
            className="mt-3 space-y-1 rounded border border-[#141414]/30 bg-[#F3F3EF] p-2.5 text-xs text-[#141414]"
            role="status"
          >
            {warnings.map((w, i) => (
              <p key={i}>{w}</p>
            ))}
          </div>
        )}

        {hasDupTitles && (
          <p className="mt-2 text-xs text-[#52524E]">
            Catatan: ada judul frame yang sama (diperbolehkan, tapi bisa membingungkan saat
            Before/After).
          </p>
        )}

        {frames.length > 0 && (
          <div className="mt-3 space-y-2">
            {frames.map((fr, idx) => (
              <div
                key={fr.id}
                className="flex items-center gap-2.5 rounded border border-[#DFDFD8] bg-[#FAFAF8] p-2"
              >
                {fr.mediaType === "video" ? (
                  <video
                    src={fr.previewUrl}
                    muted
                    className="h-11 w-14 shrink-0 rounded bg-black object-cover"
                  />
                ) : (
                  <img
                    src={fr.previewUrl}
                    alt={fr.title}
                    className="h-11 w-14 shrink-0 rounded object-cover"
                  />
                )}
                {fr.mediaType === "video" && (
                  <span className="font-mono-data shrink-0 rounded bg-[#141414] px-1.5 py-0.5 text-[10px] font-bold text-[#F3F3EF]">
                    VIDEO {formatTimecode(Number(fr.frameMeta?.durationMs ?? 0))}
                  </span>
                )}
                {fr.mediaType === "pdf_page" && fr.frameMeta && (
                  <span className="font-mono-data shrink-0 rounded bg-[#141414] px-1.5 py-0.5 text-[10px] font-bold text-[#F3F3EF]">
                    PDF {String(fr.frameMeta.pageNumber ?? "")}/
                    {String(fr.frameMeta.totalPages ?? "")}
                  </span>
                )}
                <input
                  value={fr.title}
                  onChange={(e) =>
                    setFrames((prev) =>
                      prev.map((item) =>
                        item.id === fr.id ? { ...item, title: e.target.value } : item
                      )
                    )
                  }
                  className="min-h-[34px] flex-1 rounded border border-[#C9C9C0] bg-white px-2 text-xs"
                />
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label="Geser ke atas"
                    disabled={idx === 0}
                    onClick={() => moveFrame(idx, -1)}
                    className="rounded p-1 text-[#52524E] disabled:opacity-30"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Geser ke bawah"
                    disabled={idx === frames.length - 1}
                    onClick={() => moveFrame(idx, 1)}
                    className="rounded p-1 text-[#52524E] disabled:opacity-30"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Hapus frame"
                    onClick={() => {
                      URL.revokeObjectURL(fr.previewUrl);
                      setFrames((prev) => prev.filter((item) => item.id !== fr.id));
                    }}
                    className="rounded p-1 text-[#141414] hover:bg-[#141414]/5"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {frames.length >= 2 && (
          <div className="mt-3 rounded border border-[#DFDFD8] bg-[#FAFAF8] p-2.5">
            <p className="text-xs font-semibold text-[#141414]">Mode review versi</p>
            <div className="mt-1.5 flex flex-wrap gap-2">
              <button
                type="button"
                aria-pressed={versionMode === "standard"}
                onClick={() => setVersionMode("standard")}
                className={`rounded border px-2.5 py-1 text-xs font-semibold ${
                  versionMode === "standard"
                    ? "border-[#141414] bg-[#141414] text-[#F3F3EF]"
                    : "border-[#C9C9C0] bg-white text-[#52524E]"
                }`}
              >
                Revisi Standar
              </button>
              <button
                type="button"
                aria-pressed={versionMode === "concept_vote"}
                onClick={() => setVersionMode("concept_vote")}
                className={`rounded border px-2.5 py-1 text-xs font-semibold ${
                  versionMode === "concept_vote"
                    ? "border-[#141414] bg-[#141414] text-[#F3F3EF]"
                    : "border-[#C9C9C0] bg-white text-[#52524E]"
                }`}
              >
                Voting Konsep A/B
              </button>
            </div>
          </div>
        )}

        <div className="mt-4">
          <label className="block text-xs font-semibold">Catatan rilis untuk klien</label>
          <textarea
            rows={4}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Apa yang berubah di versi ini..."
            className="mt-1 w-full rounded border border-[#C9C9C0] p-2.5 text-xs"
          />
        </div>

        {error && <InlineError className="mt-2">{error}</InlineError>}

        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            disabled={uploading}
            onClick={onClose}
            className="min-h-[40px] rounded border border-[#C9C9C0] px-4 text-sm font-semibold"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={frames.length === 0 || uploading}
            className="min-h-[40px] rounded bg-[#141414] px-4 text-sm font-semibold text-[#F3F3EF] disabled:opacity-45"
          >
            {uploading ? "Mengunggah..." : `Simpan v${nextVersionNumber}`}
          </button>
        </div>
      </form>
    </div>
  );
}
