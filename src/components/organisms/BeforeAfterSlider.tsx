"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeftRight, Sparkles, X } from "lucide-react";
import type { DesignFrameRecord, DesignVersionRecord } from "@/lib/domain/types";
import { renderVisualDiffToCanvas } from "@/lib/canvas/image-diff";
import { getDictionary, type AppLocale } from "@/lib/i18n";
import { useFocusTrap } from "@/lib/a11y/use-focus-trap";

interface BeforeAfterSliderProps {
  open: boolean;
  versions: DesignVersionRecord[];
  frames: DesignFrameRecord[];
  initialFrameTitle?: string;
  locale?: AppLocale;
  onClose: () => void;
}

export function BeforeAfterSlider({
  open,
  versions,
  frames,
  initialFrameTitle,
  locale = "id",
  onClose,
}: BeforeAfterSliderProps) {
  const dict = getDictionary(locale);
  const sortedVersions = useMemo(
    () => [...versions].sort((a, b) => a.version_number - b.version_number),
    [versions]
  );

  const [beforeVersionId, setBeforeVersionId] = useState<string>(sortedVersions[0]?.id ?? "");
  const [afterVersionId, setAfterVersionId] = useState<string>(
    sortedVersions[sortedVersions.length - 1]?.id ?? ""
  );
  const [split, setSplit] = useState(50);
  const [showDiff, setShowDiff] = useState(false);
  const [diffMessage, setDiffMessage] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const beforeImgRef = useRef<HTMLImageElement | null>(null);
  const afterImgRef = useRef<HTMLImageElement | null>(null);
  const diffCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const frameTitles = useMemo(() => {
    const titles = new Set<string>();
    frames.forEach((f) => titles.add(f.title));
    return Array.from(titles);
  }, [frames]);

  const [selectedTitle, setSelectedTitle] = useState<string>(
    initialFrameTitle || frameTitles[0] || ""
  );

  // Esc closes the comparison, like every other dialog.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const trapRef = useFocusTrap<HTMLDivElement>(open);

  const activeTitle = frameTitles.includes(selectedTitle) ? selectedTitle : frameTitles[0] || "";

  const beforeVersion = sortedVersions.find((v) => v.id === beforeVersionId) ?? sortedVersions[0];
  const afterVersion =
    sortedVersions.find((v) => v.id === afterVersionId) ??
    sortedVersions[sortedVersions.length - 1];

  const beforeFrame = frames.find(
    (f) => f.version_id === beforeVersion?.id && f.title === activeTitle
  );
  const afterFrame = frames.find(
    (f) => f.version_id === afterVersion?.id && f.title === activeTitle
  );

  useEffect(() => {
    if (!open || !showDiff || !beforeFrame || !afterFrame) {
      setDiffMessage(null);
      return;
    }

    const beforeEl = beforeImgRef.current;
    const afterEl = afterImgRef.current;
    const canvasEl = diffCanvasRef.current;
    if (!beforeEl || !afterEl || !canvasEl) return;

    const runDiff = () => {
      if (!beforeEl.complete || !afterEl.complete) return;
      const result = renderVisualDiffToCanvas(beforeEl, afterEl, canvasEl);
      if (result.status === "size_mismatch") {
        setDiffMessage(dict.workspace.diffMismatch);
      } else if (result.status === "ready" && result.changedPixels === 0) {
        setDiffMessage(dict.workspace.diffClean);
      } else if (result.status === "error") {
        setDiffMessage(dict.workspace.diffMismatch);
      } else {
        setDiffMessage(null);
      }
    };

    runDiff();
    beforeEl.addEventListener("load", runDiff);
    afterEl.addEventListener("load", runDiff);
    return () => {
      beforeEl.removeEventListener("load", runDiff);
      afterEl.removeEventListener("load", runDiff);
    };
  }, [
    open,
    showDiff,
    beforeFrame,
    afterFrame,
    dict.workspace.diffClean,
    dict.workspace.diffMismatch,
  ]);

  if (!open) return null;

  const dimensionMismatch =
    beforeFrame &&
    afterFrame &&
    Math.abs(
      beforeFrame.width_px / beforeFrame.height_px - afterFrame.width_px / afterFrame.height_px
    ) > 0.03;

  function updateFromPointer(clientX: number) {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = Math.min(98, Math.max(2, ((clientX - rect.left) / rect.width) * 100));
    setSplit(Math.round(pct));
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        ref={trapRef}
        tabIndex={-1}
        aria-modal="true"
        aria-label="Perbandingan Before After"
        className="w-full max-w-4xl rounded-xl border border-slate-700 bg-[#0F172A] p-4 text-[#F8FAFC] shadow-2xl sm:p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div>
            <h2 className="text-base font-bold">Bandingkan Before / After</h2>
            <p className="text-xs text-slate-400">
              Geser pembatas tengah atau pakai tombol panah kiri/kanan.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup perbandingan"
            className="inline-flex h-9 w-9 items-center justify-center rounded border border-slate-700 text-slate-300 hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
          <label className="flex items-center gap-1.5">
            <span className="text-slate-400">Before:</span>
            <select
              value={beforeVersion?.id ?? ""}
              onChange={(e) => setBeforeVersionId(e.target.value)}
              className="font-mono-data rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-white"
            >
              {sortedVersions.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-1.5">
            <span className="text-slate-400">After:</span>
            <select
              value={afterVersion?.id ?? ""}
              onChange={(e) => setAfterVersionId(e.target.value)}
              className="font-mono-data rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-white"
            >
              {sortedVersions.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-1.5">
            <span className="text-slate-400">Frame:</span>
            <select
              value={activeTitle}
              onChange={(e) => setSelectedTitle(e.target.value)}
              className="rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-white"
            >
              {frameTitles.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            aria-pressed={showDiff}
            onClick={() => setShowDiff((v) => !v)}
            className={`inline-flex min-h-[32px] items-center gap-1.5 rounded border px-2.5 py-1 text-xs font-semibold transition ${
              showDiff
                ? "border-[#F43F5E] bg-[#F43F5E]/20 text-rose-200"
                : "border-slate-700 bg-slate-900 text-slate-200 hover:border-slate-500"
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{dict.workspace.diffToggle}</span>
          </button>
        </div>

        {showDiff && diffMessage && (
          <p
            data-testid="diff-status-message"
            className="mt-2 rounded border border-amber-800 bg-amber-950/60 px-3 py-1.5 text-xs text-amber-200"
          >
            {diffMessage}
          </p>
        )}

        {dimensionMismatch && (
          <p className="mt-2 rounded border border-amber-800 bg-amber-950/60 px-3 py-1.5 text-xs text-amber-200">
            Rasio tinggi kedua frame berbeda; diselaraskan pada lebar yang sama.
          </p>
        )}

        <div className="mt-4 max-h-[68vh] overflow-auto">
          {!beforeFrame || !afterFrame ? (
            <div className="rounded-lg border border-slate-800 bg-slate-900 p-8 text-center text-sm text-slate-300">
              Frame &ldquo;{activeTitle}&rdquo; hanya ada di salah satu versi. Pilih frame lain di
              atas.
            </div>
          ) : (
            <div
              ref={containerRef}
              tabIndex={0}
              role="slider"
              aria-label="Pembatas Before After"
              aria-valuemin={2}
              aria-valuemax={98}
              aria-valuenow={split}
              onPointerMove={(e) => {
                if (dragging) updateFromPointer(e.clientX);
              }}
              onPointerUp={() => setDragging(false)}
              onKeyDown={(e) => {
                if (e.key === "ArrowLeft") setSplit((s) => Math.max(2, s - 4));
                if (e.key === "ArrowRight") setSplit((s) => Math.min(98, s + 4));
              }}
              className="relative mx-auto w-full max-w-3xl overflow-hidden rounded-lg border border-slate-700 select-none focus:outline-none"
            >
              <img
                ref={afterImgRef}
                crossOrigin="anonymous"
                src={afterFrame.signed_url || afterFrame.image_path}
                alt={`After ${afterVersion?.label}`}
                className="pointer-events-none block w-full"
              />
              <div
                data-testid="before-after-overlay"
                style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}
                className="absolute inset-0"
              >
                <img
                  ref={beforeImgRef}
                  crossOrigin="anonymous"
                  src={beforeFrame.signed_url || beforeFrame.image_path}
                  alt={`Before ${beforeVersion?.label}`}
                  className="pointer-events-none block w-full"
                />
              </div>
              {showDiff && !diffMessage && (
                <canvas
                  ref={diffCanvasRef}
                  data-testid="visual-diff-canvas"
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 h-full w-full"
                />
              )}
              <div
                onPointerDown={(e) => {
                  setDragging(true);
                  (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                }}
                style={{ left: `${split}%` }}
                className="absolute top-0 bottom-0 z-10 w-0.5 cursor-ew-resize bg-[#F3F3EF] shadow-[0_0_0_1px_#141414]"
              >
                <div className="absolute top-1/2 left-1/2 flex h-9 w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-[#F3F3EF] bg-[#141414] text-[#F3F3EF] shadow-lg">
                  <ArrowLeftRight className="h-4 w-4" />
                </div>
              </div>
              <span className="font-mono-data absolute top-2.5 left-2.5 rounded bg-[#141414]/85 px-2 py-0.5 text-[11px] font-semibold text-[#F3F3EF]">
                {beforeVersion?.label} (Before)
              </span>
              <span className="font-mono-data absolute top-2.5 right-2.5 rounded bg-[#141414]/85 px-2 py-0.5 text-[11px] font-semibold text-[#F3F3EF]">
                {afterVersion?.label} (After)
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
