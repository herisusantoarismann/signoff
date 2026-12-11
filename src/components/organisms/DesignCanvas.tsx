"use client";

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  BoxSelect,
  Eye,
  EyeOff,
  Hand,
  MapPin,
  Maximize2,
  Minus,
  MoreHorizontal,
  Plus,
} from "lucide-react";
import {
  clampZoom,
  clientPointToNormalized,
  computePinDisplayOffsets,
  dragRectToNormalizedBox,
} from "@/lib/canvas/coordinates";
import { formatTimecode } from "@/lib/canvas/timecode";
import {
  PIN_CATEGORY_LABELS,
  PIN_STATUS_LABELS,
  type ActorRole,
  type ClientMetaSnapshot,
  type DesignFrameRecord,
  type PinCategory,
  type PinKind,
  type PinRecord,
  type PinVisibility,
} from "@/lib/domain/types";
import { getDictionary, type AppLocale } from "@/lib/i18n";

export type CanvasTool = "pin" | "box" | "pan";

export interface PendingPinInput {
  kind: PinKind;
  xNorm: number;
  yNorm: number;
  wNorm?: number;
  hNorm?: number;
  timestampMs?: number | null;
  visibility?: PinVisibility;
  category: PinCategory;
  body: string;
  clientMeta: ClientMetaSnapshot;
}

interface DesignCanvasProps {
  frame: DesignFrameRecord | null;
  pins: PinRecord[];
  ghostPins?: PinRecord[];
  selectedPinId: string | null;
  locked: boolean;
  lockedReason?: string;
  tool: CanvasTool;
  onToolChange: (tool: CanvasTool) => void;
  hideResolved: boolean;
  onToggleHideResolved: () => void;
  peekPreviousPins: boolean;
  canPeekPrevious: boolean;
  onTogglePeekPrevious: () => void;
  onSelectPin: (pinId: string) => void;
  onCreatePin: (input: PendingPinInput) => Promise<void> | void;
  actorRole?: ActorRole;
  locale?: AppLocale;
  onVerifyPinFix?: (
    pinId: string,
    decision: "confirmed" | "rejected",
    comment?: string
  ) => Promise<void> | void;
  focusTrigger?: number;
}

const STATUS_DOT_BG: Record<PinRecord["status"], string> = {
  open: "bg-[#F43F5E]",
  in_progress: "bg-[#3B82F6]",
  resolved: "bg-[#10B981]",
};

const BOX_BORDER_STYLE: Record<PinRecord["status"], string> = {
  open: "border-[#F43F5E] bg-[#F43F5E]/10",
  in_progress: "border-[#3B82F6] bg-[#3B82F6]/10",
  resolved: "border-[#10B981] bg-[#10B981]/10",
};

function captureClientMeta(): ClientMetaSnapshot {
  if (typeof window === "undefined") return { viewport: "Desktop" };
  const w = window.innerWidth;
  const h = window.innerHeight;
  const prefix = w < 768 ? "Mobile" : "Desktop";
  return { viewport: `${prefix} ${w}×${h}` };
}

export function DesignCanvas({
  frame,
  pins,
  ghostPins = [],
  selectedPinId,
  locked,
  lockedReason,
  tool,
  onToolChange,
  hideResolved,
  onToggleHideResolved,
  peekPreviousPins,
  canPeekPrevious,
  onTogglePeekPrevious,
  onSelectPin,
  onCreatePin,
  actorRole,
  locale = "id",
  onVerifyPinFix,
  focusTrigger = 0,
}: DesignCanvasProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const [zoom, setZoom] = useState<number>(1);
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [imgRetryKey, setImgRetryKey] = useState(0);
  // Image load state is tied to the exact image being shown. A new frame, retry, or refreshed
  // signed URL gets a new key and therefore starts as "loading" without an effect. (The old
  // effect reset ran AFTER a cached image's onLoad, leaving the canvas stuck on "Memuat".)
  const imageKey = frame
    ? `${frame.id}|${imgRetryKey}|${frame.signed_url || frame.image_path}`
    : "";
  const [imgState, setImgState] = useState<{ key: string; status: "ready" | "error" } | null>(null);
  const imgStatus: "loading" | "ready" | "error" =
    imgState && imgState.key === imageKey ? imgState.status : "loading";
  const [isMobile, setIsMobile] = useState(false);
  const [moreToolsOpen, setMoreToolsOpen] = useState(false);
  const [sheetBottom, setSheetBottom] = useState(0);

  const [dragBoxStart, setDragBoxStart] = useState<{ x: number; y: number } | null>(null);
  const [dragBoxCur, setDragBoxCur] = useState<{ x: number; y: number } | null>(null);
  const [activeGhostPinId, setActiveGhostPinId] = useState<string | null>(null);
  const [ghostRejectComment, setGhostRejectComment] = useState("");
  const [verifyingGhostId, setVerifyingGhostId] = useState<string | null>(null);
  const [panDrag, setPanDrag] = useState<{
    startX: number;
    startY: number;
    scrollLeft: number;
    scrollTop: number;
  } | null>(null);

  const [composer, setComposer] = useState<{
    kind: PinKind;
    xNorm: number;
    yNorm: number;
    wNorm?: number;
    hNorm?: number;
    timestampMs?: number | null;
  } | null>(null);
  const [composerCategory, setComposerCategory] = useState<PinCategory>("layout");
  const [composerBody, setComposerBody] = useState("");
  const [composerInternalOnly, setComposerInternalOnly] = useState(false);
  const [submittingPin, setSubmittingPin] = useState(false);

  const effectiveTool: CanvasTool = spaceHeld ? "pan" : locked && tool !== "pan" ? "pan" : tool;

  useEffect(() => {
    setComposer(null);
  }, [frame?.id]);

  // Phones (< 640px) get a bottom-sheet composer rendered outside the zoom transform.
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(max-width: 639px)");
    const update = () => setIsMobile(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  // Keep the mobile sheet above the on-screen keyboard (visualViewport shrinks when it opens).
  useEffect(() => {
    if (!isMobile || !composer || typeof window === "undefined" || !window.visualViewport) return;
    const vv = window.visualViewport;
    const update = () =>
      setSheetBottom(Math.max(0, window.innerHeight - (vv.height + vv.offsetTop)));
    update();
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
    };
  }, [isMobile, composer]);

  // On phones, scroll so the spot being pinned stays visible above the sheet.
  useEffect(() => {
    if (!isMobile || !composer || !stageRef.current || !surfaceRef.current) return;
    const stage = stageRef.current;
    const y = composer.yNorm * surfaceRef.current.offsetHeight * zoom;
    stage.scrollTo({ top: Math.max(0, y - 96), behavior: "smooth" });
  }, [isMobile, composer, zoom]);

  /** Marks an already-cached image ready (its load event may fire before React attaches onLoad). */
  function markIfAlreadyLoaded(img: HTMLImageElement | null) {
    if (img && img.complete && img.naturalWidth > 0 && imgStatus === "loading") {
      setImgState({ key: imageKey, status: "ready" });
    }
  }

  // Hold Space for Pan, Esc to cancel composer
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (document.activeElement as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
        if (e.key === "Escape") {
          setComposer(null);
        }
        return;
      }
      if (e.code === "Space") {
        e.preventDefault();
        setSpaceHeld(true);
      } else if (e.key === "Escape") {
        setComposer(null);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space") setSpaceHeld(false);
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, []);

  // Scroll/center selected pin when triggered from sidebar or deep link
  useEffect(() => {
    if (!selectedPinId || !stageRef.current || !surfaceRef.current) return;
    const pin = pins.find((p) => p.id === selectedPinId);
    if (!pin) return;
    if (frame?.media_type === "video" && typeof pin.timestamp_ms === "number" && videoRef.current) {
      videoRef.current.pause?.();
      videoRef.current.currentTime = pin.timestamp_ms / 1000;
    }
    const stage = stageRef.current;
    const surface = surfaceRef.current;
    const targetX = pin.x_norm * surface.offsetWidth * zoom - stage.clientWidth / 2;
    const targetY = pin.y_norm * surface.offsetHeight * zoom - stage.clientHeight / 2;
    stage.scrollTo({
      left: Math.max(0, targetX),
      top: Math.max(0, targetY),
      behavior: "smooth",
    });
  }, [selectedPinId, focusTrigger, pins, zoom, frame?.media_type]);

  const visiblePins = pins.filter((p) => !(hideResolved && p.status === "resolved"));
  const offsets = computePinDisplayOffsets(visiblePins);

  function handleFitZoom() {
    if (!stageRef.current || !frame) {
      setZoom(1);
      return;
    }
    const availW = Math.max(280, stageRef.current.clientWidth - 48);
    const naturalW = Math.min(820, Math.max(320, frame.width_px));
    setZoom(clampZoom(availW / naturalW));
  }

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if ((e.target as HTMLElement).closest("[data-pin-ui]")) return;

    if (effectiveTool === "pan" && stageRef.current) {
      setPanDrag({
        startX: e.clientX,
        startY: e.clientY,
        scrollLeft: stageRef.current.scrollLeft,
        scrollTop: stageRef.current.scrollTop,
      });
      return;
    }

    if (locked || imgStatus !== "ready" || !surfaceRef.current) return;

    if (effectiveTool === "box") {
      setDragBoxStart({ x: e.clientX, y: e.clientY });
      setDragBoxCur({ x: e.clientX, y: e.clientY });
    }
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (panDrag && stageRef.current) {
      stageRef.current.scrollLeft = panDrag.scrollLeft - (e.clientX - panDrag.startX);
      stageRef.current.scrollTop = panDrag.scrollTop - (e.clientY - panDrag.startY);
      return;
    }
    if (dragBoxStart) {
      setDragBoxCur({ x: e.clientX, y: e.clientY });
    }
  }

  function handlePointerUp(e: React.PointerEvent<HTMLDivElement>) {
    if (panDrag) {
      setPanDrag(null);
      return;
    }
    if (!surfaceRef.current || locked || imgStatus !== "ready") return;
    if ((e.target as HTMLElement).closest("[data-pin-ui]")) return;

    const rect = surfaceRef.current.getBoundingClientRect();

    const captureVideoTimestamp = () => {
      if (frame?.media_type !== "video" || !videoRef.current) return null;
      videoRef.current.pause?.();
      const ct = videoRef.current.currentTime;
      return typeof ct === "number" && Number.isFinite(ct) ? Math.max(0, Math.round(ct * 1000)) : 0;
    };

    if (effectiveTool === "box" && dragBoxStart) {
      const selection = dragRectToNormalizedBox(dragBoxStart, { x: e.clientX, y: e.clientY }, rect);
      setDragBoxStart(null);
      setDragBoxCur(null);
      setComposer({ ...selection, timestampMs: captureVideoTimestamp() });
      setComposerBody("");
      return;
    }

    if (effectiveTool === "pin") {
      const pt = clientPointToNormalized(e.clientX, e.clientY, rect);
      setComposer({
        kind: "point",
        xNorm: pt.xNorm,
        yNorm: pt.yNorm,
        timestampMs: captureVideoTimestamp(),
      });
      setComposerBody("");
    }
  }

  async function submitComposer(e: React.FormEvent) {
    e.preventDefault();
    if (!composer || !composerBody.trim() || submittingPin) return;
    setSubmittingPin(true);
    try {
      await onCreatePin({
        kind: composer.kind,
        xNorm: composer.xNorm,
        yNorm: composer.yNorm,
        wNorm: composer.wNorm,
        hNorm: composer.hNorm,
        ...(typeof composer.timestampMs === "number" ? { timestampMs: composer.timestampMs } : {}),
        ...(actorRole === "owner" && composerInternalOnly
          ? { visibility: "internal_team" as const }
          : {}),
        category: composerCategory,
        body: composerBody.trim(),
        clientMeta: captureClientMeta(),
      });
      setComposer(null);
      setComposerBody("");
      setComposerInternalOnly(false);
    } catch {
      // The page already said why; keep the composer and its text so nothing typed is lost.
    } finally {
      setSubmittingPin(false);
    }
  }

  function renderComposerFields(mobile: boolean) {
    if (!composer) return null;
    const btn = mobile ? "min-h-[44px] px-4 text-sm" : "min-h-[34px] px-3 text-xs";
    return (
      <>
        <div className="mb-2 flex items-center justify-between">
          <span className={mobile ? "text-sm font-bold" : "text-xs font-bold"}>
            {composer.kind === "box" ? "Catatan area" : "Pin baru"}
            {typeof composer.timestampMs === "number" && (
              <span className="font-mono-data ml-1.5 rounded bg-[#141414] px-1.5 py-0.5 text-[10px] font-bold text-[#F3F3EF]">
                @ {formatTimecode(composer.timestampMs)}
              </span>
            )}
          </span>
          {!mobile && (
            <span className="text-[11px] text-[#52524E]">{lockedReason || "Esc untuk batal"}</span>
          )}
        </div>
        <div className="mb-2 flex flex-wrap gap-1.5">
          {(Object.keys(PIN_CATEGORY_LABELS) as PinCategory[]).map((cat) => (
            <button
              key={cat}
              type="button"
              aria-pressed={composerCategory === cat}
              onClick={() => setComposerCategory(cat)}
              className={`rounded border font-medium ${
                mobile ? "min-h-[36px] px-3 text-xs" : "px-2 py-0.5 text-[11px]"
              } ${
                composerCategory === cat
                  ? "border-[#141414] bg-[#141414] text-[#F3F3EF]"
                  : "border-[#DFDFD8] bg-[#F3F3EF] text-[#52524E]"
              }`}
            >
              {PIN_CATEGORY_LABELS[cat]}
            </button>
          ))}
        </div>
        <textarea
          autoFocus
          rows={mobile ? 2 : 3}
          value={composerBody}
          onChange={(e) => setComposerBody(e.target.value)}
          placeholder="Tulis revisi spesifik di titik ini..."
          className="w-full rounded border border-[#C9C9C0] p-2 text-base text-[#141414] focus:border-[#141414] focus:outline-none sm:text-sm"
        />
        {actorRole === "owner" && (
          <label className="mt-2 flex cursor-pointer items-center gap-2 text-[11px] font-medium text-violet-900">
            <input
              type="checkbox"
              checked={composerInternalOnly}
              onChange={(e) => setComposerInternalOnly(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-[#C9C9C0]"
            />
            <span>Catatan internal tim (tersembunyi dari klien)</span>
          </label>
        )}
        <div className="mt-2 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setComposer(null)}
            className={`${btn} rounded border border-[#C9C9C0] font-semibold text-[#141414]`}
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={!composerBody.trim() || submittingPin}
            className={`${btn} rounded bg-[#141414] font-semibold text-[#F3F3EF] disabled:opacity-45`}
          >
            {submittingPin ? "Menyimpan..." : "Simpan"}
          </button>
        </div>
      </>
    );
  }

  if (!frame) {
    return (
      <div className="canvas-grid-bg flex flex-1 items-center justify-center p-8 text-center text-slate-300">
        <p className="text-sm">Belum ada frame di versi ini.</p>
      </div>
    );
  }

  const imageSrc = frame.signed_url || frame.image_path;
  const baseWidthPx = Math.min(820, Math.max(300, frame.width_px));

  // Live drag box preview in normalized coordinates
  let liveBoxPreview: { left: number; top: number; width: number; height: number } | null = null;
  if (dragBoxStart && dragBoxCur && surfaceRef.current) {
    const sel = dragRectToNormalizedBox(
      dragBoxStart,
      dragBoxCur,
      surfaceRef.current.getBoundingClientRect(),
      0
    );
    if (sel.kind === "box") {
      liveBoxPreview = {
        left: sel.xNorm * 100,
        top: sel.yNorm * 100,
        width: sel.wNorm * 100,
        height: sel.hNorm * 100,
      };
    }
  }

  return (
    <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
      <div
        ref={stageRef}
        className="canvas-grid-bg relative flex-1 overflow-auto p-3 pb-36 sm:p-6 md:p-8 md:pb-24"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
      >
        <div className="mx-auto flex justify-center">
          <div
            ref={surfaceRef}
            data-testid="canvas-surface"
            style={{
              width: `${baseWidthPx}px`,
              transform: `scale(${zoom})`,
              transformOrigin: "top center",
            }}
            className={`relative max-w-full rounded-md shadow-2xl select-none ${
              effectiveTool === "pin"
                ? "cursor-crosshair"
                : effectiveTool === "box"
                  ? "cursor-cell"
                  : "cursor-grab"
            }`}
          >
            {imgStatus === "loading" && (
              <div className="flex aspect-[16/10] w-full animate-pulse items-center justify-center rounded-md bg-slate-800 text-xs text-slate-400">
                Memuat gambar desain...
              </div>
            )}

            {imgStatus === "error" ? (
              <div className="flex aspect-[16/10] w-full flex-col items-center justify-center gap-3 rounded-md border border-slate-700 bg-slate-900 p-6 text-center text-slate-300">
                <p className="text-sm">Gambar gagal dimuat.</p>
                <button
                  type="button"
                  onClick={() => setImgRetryKey((k) => k + 1)}
                  className="rounded bg-[#F3F3EF] px-3 py-1.5 text-xs font-semibold text-[#141414]"
                >
                  Muat ulang gambar
                </button>
              </div>
            ) : frame.media_type === "video" ? (
              <video
                key={`${frame.id}-${imgRetryKey}`}
                ref={videoRef}
                src={imageSrc}
                controls
                playsInline
                onLoadedMetadata={() => setImgState({ key: imageKey, status: "ready" })}
                onError={() => setImgState({ key: imageKey, status: "error" })}
                className="block w-full rounded-md bg-black"
              />
            ) : (
              <img
                key={`${frame.id}-${imgRetryKey}`}
                ref={markIfAlreadyLoaded}
                src={imageSrc}
                alt={frame.title}
                onLoad={() => setImgState({ key: imageKey, status: "ready" })}
                onError={() => setImgState({ key: imageKey, status: "error" })}
                className={`pointer-events-none block w-full rounded-md ${
                  imgStatus === "ready" ? "opacity-100" : "h-0 opacity-0"
                }`}
              />
            )}

            {/* Ghost v1 Pins ("Intip Pin v1" & Client Fix Confirmation) */}
            {imgStatus === "ready" &&
              peekPreviousPins &&
              ghostPins.map((gp) => {
                const isInteractiveResolved =
                  actorRole === "client" && Boolean(onVerifyPinFix) && gp.status === "resolved";
                const isOpenGhost = activeGhostPinId === gp.id;
                const firstBody = gp.comments.find((c) => !c.deleted_at)?.body ?? "";

                if (!isInteractiveResolved) {
                  return (
                    <div
                      key={`ghost-${gp.id}`}
                      aria-hidden="true"
                      style={{
                        left: `${gp.x_norm * 100}%`,
                        top: `${gp.y_norm * 100}%`,
                      }}
                      className="font-mono-data pointer-events-none absolute z-10 flex h-6 w-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-dashed border-[#F3F3EF]/75 bg-slate-900/65 text-[10px] font-bold text-[#F3F3EF] opacity-45"
                    >
                      {gp.pin_number}
                    </div>
                  );
                }

                const dict = getDictionary(locale);
                return (
                  <div
                    key={`ghost-${gp.id}`}
                    data-pin-ui="true"
                    style={{
                      left: `${gp.x_norm * 100}%`,
                      top: `${gp.y_norm * 100}%`,
                    }}
                    className="absolute z-20 -translate-x-1/2 -translate-y-1/2"
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveGhostPinId(isOpenGhost ? null : gp.id);
                        setGhostRejectComment("");
                      }}
                      aria-label={`Intip Pin #${gp.pin_number} (${gp.client_verified_at ? dict.workspace.fixVerifiedLabel : dict.workspace.fixConfirmOk})`}
                      className={`font-mono-data flex h-7 min-w-[28px] items-center justify-center rounded-full border-2 border-dashed px-1.5 text-[10px] font-bold shadow-md transition ${
                        gp.client_verified_at
                          ? "border-[#10B981] bg-[#10B981] text-[#141414]"
                          : "border-[#F3F3EF] bg-slate-900/90 text-[#F3F3EF] hover:scale-110"
                      }`}
                    >
                      v1 #{gp.pin_number}
                    </button>

                    {isOpenGhost && (
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="mt-1.5 w-64 rounded-lg border border-[#141414] bg-white p-3 text-xs text-[#141414] shadow-2xl"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <strong className="font-mono-data">Pin #{gp.pin_number}</strong>
                          {gp.client_verified_at && (
                            <span className="rounded bg-[#10B981]/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">
                              {dict.workspace.fixVerifiedLabel}
                            </span>
                          )}
                        </div>
                        {firstBody && (
                          <p className="mt-1 line-clamp-3 text-[#52524E]">{firstBody}</p>
                        )}
                        {!gp.client_verified_at && onVerifyPinFix && (
                          <div className="mt-2.5 space-y-2 border-t border-[#DFDFD8] pt-2">
                            <input
                              value={ghostRejectComment}
                              onChange={(e) => setGhostRejectComment(e.target.value)}
                              placeholder={dict.workspace.fixRejectPlaceholder}
                              className="min-h-[32px] w-full rounded border border-[#C9C9C0] px-2 text-xs"
                            />
                            <div className="flex gap-1.5">
                              <button
                                type="button"
                                disabled={verifyingGhostId === gp.id}
                                onClick={async () => {
                                  setVerifyingGhostId(gp.id);
                                  try {
                                    await onVerifyPinFix(gp.id, "confirmed");
                                    setActiveGhostPinId(null);
                                  } finally {
                                    setVerifyingGhostId(null);
                                  }
                                }}
                                className="min-h-[32px] flex-1 rounded bg-[#141414] px-2 font-bold text-[#F3F3EF] disabled:opacity-50"
                              >
                                {dict.workspace.fixConfirmOk}
                              </button>
                              <button
                                type="button"
                                disabled={verifyingGhostId === gp.id}
                                onClick={async () => {
                                  setVerifyingGhostId(gp.id);
                                  try {
                                    await onVerifyPinFix(gp.id, "rejected", ghostRejectComment);
                                    setActiveGhostPinId(null);
                                  } finally {
                                    setVerifyingGhostId(null);
                                  }
                                }}
                                className="min-h-[32px] flex-1 rounded border border-[#141414] px-2 font-semibold text-[#141414] hover:bg-[#F3F3EF] disabled:opacity-50"
                              >
                                {dict.workspace.fixConfirmReject}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

            {/* Active Frame Pins & Area Boxes */}
            {imgStatus === "ready" &&
              visiblePins.map((pin) => {
                const isSelected = selectedPinId === pin.id;
                const isDraft = pin.submitted_at === null;
                const nudge = offsets[pin.id] ?? { dx: 0, dy: 0 };

                if (pin.kind === "box" && pin.w_norm !== null && pin.h_norm !== null) {
                  return (
                    <div
                      key={pin.id}
                      data-pin-ui="true"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectPin(pin.id);
                      }}
                      style={{
                        left: `${pin.x_norm * 100}%`,
                        top: `${pin.y_norm * 100}%`,
                        width: `${pin.w_norm * 100}%`,
                        height: `${pin.h_norm * 100}%`,
                      }}
                      className={`absolute z-10 cursor-pointer rounded border-2 border-dashed transition ${
                        BOX_BORDER_STYLE[pin.status]
                      } ${isSelected ? "ring-2 ring-[#F3F3EF] ring-offset-1 ring-offset-slate-900" : ""}`}
                    >
                      <button
                        type="button"
                        aria-label={`Pin ${pin.pin_number}, ${PIN_CATEGORY_LABELS[pin.category]}, ${PIN_STATUS_LABELS[pin.status]}, oleh ${pin.author_name}`}
                        className={`font-mono-data absolute -top-3 -left-2 flex h-6 min-w-[24px] items-center justify-center rounded-full border-2 px-1 text-[11px] font-bold text-[#141414] shadow ${
                          STATUS_DOT_BG[pin.status]
                        } ${isDraft ? "border-dashed border-[#F3F3EF]" : "border-white"}`}
                      >
                        {pin.pin_number}
                      </button>
                    </div>
                  );
                }

                return (
                  <button
                    key={pin.id}
                    type="button"
                    data-pin-ui="true"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectPin(pin.id);
                    }}
                    aria-label={`Pin ${pin.pin_number}, ${PIN_CATEGORY_LABELS[pin.category]}, ${PIN_STATUS_LABELS[pin.status]}, oleh ${pin.author_name}`}
                    style={{
                      left: `${pin.x_norm * 100}%`,
                      top: `${pin.y_norm * 100}%`,
                      transform: `translate(calc(-50% + ${nudge.dx}px), calc(-50% + ${nudge.dy}px))`,
                    }}
                    className="absolute z-20 flex h-11 w-11 items-center justify-center rounded-full bg-transparent p-0 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#F3F3EF]"
                  >
                    <span
                      className={`font-mono-data flex h-7 w-7 items-center justify-center rounded-full border-2 text-xs font-bold text-[#141414] shadow-md transition ${
                        STATUS_DOT_BG[pin.status]
                      } ${isDraft ? "border-dashed border-[#F3F3EF]" : "border-white"} ${
                        isSelected ? "scale-115 ring-4 ring-[#F3F3EF]/35" : ""
                      }`}
                    >
                      {pin.pin_number}
                    </span>
                    {isDraft && (
                      <span className="absolute -top-1 -right-2 rounded border border-[#F3F3EF] bg-[#141414] px-1 text-[9px] font-bold text-[#F3F3EF]">
                        Draft
                      </span>
                    )}
                  </button>
                );
              })}

            {/* Leader callout for the selected pin: dot → 45° line → ink block, the logo as UI */}
            {imgStatus === "ready" &&
              !composer &&
              (() => {
                const pin = visiblePins.find((p) => p.id === selectedPinId);
                if (!pin) return null;
                const firstComment = pin.comments.find((c) => !c.deleted_at)?.body?.trim() ?? "";
                const text =
                  firstComment.length > 70 ? `${firstComment.slice(0, 67)}…` : firstComment;
                const flipX = pin.x_norm > 0.62;
                const flipY = pin.y_norm > 0.72;
                const LEN = 34;
                return (
                  <div
                    aria-hidden="true"
                    data-testid="pin-leader"
                    className="pointer-events-none absolute z-[25]"
                    style={{
                      left: `${pin.x_norm * 100}%`,
                      top: `${pin.y_norm * 100}%`,
                      // Keep the callout at screen size whatever the zoom.
                      transform: `scale(${1 / zoom})`,
                      transformOrigin: "0 0",
                    }}
                  >
                    <svg
                      width={LEN}
                      height={LEN}
                      className="absolute overflow-visible"
                      style={{ left: flipX ? -LEN : 0, top: flipY ? -LEN : 0 }}
                    >
                      <line
                        x1={flipX ? LEN : 0}
                        y1={flipY ? LEN : 0}
                        x2={flipX ? 0 : LEN}
                        y2={flipY ? 0 : LEN}
                        stroke="#F3F3EF"
                        strokeWidth={2.5}
                      />
                    </svg>
                    <div
                      className="absolute w-max max-w-[220px] bg-[#141414] px-2.5 py-1.5 text-xs text-[#F3F3EF] shadow-lg ring-1 ring-[#F3F3EF]/40"
                      style={{
                        left: flipX ? undefined : LEN,
                        right: flipX ? LEN : undefined,
                        top: flipY ? undefined : LEN - 2,
                        bottom: flipY ? LEN - 2 : undefined,
                      }}
                    >
                      <span className="font-mono-data font-bold">#{pin.pin_number}</span>
                      {text && <span className="ml-1.5">{text}</span>}
                    </div>
                  </div>
                );
              })()}

            {/* Live Drag Box Preview */}
            {liveBoxPreview && (
              <div
                style={{
                  left: `${liveBoxPreview.left}%`,
                  top: `${liveBoxPreview.top}%`,
                  width: `${liveBoxPreview.width}%`,
                  height: `${liveBoxPreview.height}%`,
                }}
                className="pointer-events-none absolute z-20 rounded border-2 border-dashed border-[#F43F5E] bg-[#F43F5E]/15"
              />
            )}

            {/* C04 Pin composer, desktop/tablet: popover anchored to the pin, edge-flipped */}
            {composer && !isMobile && (
              <form
                data-pin-ui="true"
                onSubmit={submitComposer}
                onClick={(e) => e.stopPropagation()}
                style={
                  {
                    "--cx": `${composer.xNorm > 0.6 ? Math.max(4, composer.xNorm * 100 - 34) : composer.xNorm * 100}%`,
                    "--cy": `${composer.yNorm > 0.65 ? Math.max(4, composer.yNorm * 100 - 30) : composer.yNorm * 100}%`,
                  } as React.CSSProperties
                }
                className="absolute top-[var(--cy)] left-[var(--cx)] z-30 w-72 rounded-lg border border-[#141414] bg-white p-3 text-[#141414] shadow-2xl"
              >
                {renderComposerFields(false)}
              </form>
            )}
          </div>
        </div>
      </div>

      {/* Floating canvas toolbar: one row on phones (view options behind "⋯"), hidden while composing */}
      {!(isMobile && composer) && (
        <div className="pointer-events-none absolute right-0 bottom-16 left-0 z-20 flex flex-col items-center gap-2 px-2 sm:px-3 md:bottom-4">
          {isMobile && moreToolsOpen && (
            <div
              aria-label="Opsi tampilan"
              className="pointer-events-auto flex flex-wrap items-center justify-center gap-1 rounded-xl border border-slate-700 bg-[#1E293B] px-2 py-1.5 text-xs text-slate-200 shadow-2xl"
            >
              {renderViewOptions()}
            </div>
          )}
          <div
            aria-label="Alat kanvas"
            className="pointer-events-auto flex max-w-full flex-nowrap items-center justify-center gap-1 rounded-xl border border-slate-700 bg-[#1E293B] px-2 py-1.5 text-xs text-slate-200 shadow-2xl sm:flex-wrap"
          >
            {!locked && (
              <>
                {toolButton("pin", <MapPin className="h-3.5 w-3.5" />, "Pin")}
                {toolButton("box", <BoxSelect className="h-3.5 w-3.5" />, "Area")}
              </>
            )}
            {toolButton("pan", <Hand className="h-3.5 w-3.5" />, "Geser")}

            {isMobile ? (
              <button
                type="button"
                aria-label="Opsi tampilan lainnya"
                aria-expanded={moreToolsOpen}
                onClick={() => setMoreToolsOpen((v) => !v)}
                className={`inline-flex h-11 w-11 items-center justify-center rounded-lg font-bold ${
                  moreToolsOpen ? "bg-[#F3F3EF] text-[#141414]" : "text-slate-300"
                }`}
              >
                <MoreHorizontal className="h-4 w-4" />
              </button>
            ) : (
              <>
                <span className="mx-0.5 h-4 w-px bg-slate-700" />
                {renderViewOptions()}
              </>
            )}
          </div>
        </div>
      )}

      {/* C04 Pin composer, phones: bottom sheet portalled outside the zoom transform,
          lifted above the on-screen keyboard and the safe area. */}
      {composer &&
        isMobile &&
        typeof document !== "undefined" &&
        createPortal(
          <form
            data-pin-ui="true"
            onSubmit={submitComposer}
            onClick={(e) => e.stopPropagation()}
            style={{ bottom: sheetBottom }}
            className="fixed inset-x-0 z-50 rounded-t-xl border-t border-[#141414] bg-white px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] text-[#141414] shadow-[0_-12px_32px_rgba(0,0,0,0.35)]"
          >
            {renderComposerFields(true)}
          </form>,
          document.body
        )}
    </div>
  );

  function toolButton(id: CanvasTool, icon: React.ReactNode, label: string) {
    const active = effectiveTool === id;
    return (
      <button
        type="button"
        aria-pressed={active}
        onClick={() => onToolChange(id)}
        className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-3 font-semibold sm:min-h-[32px] sm:px-2.5 ${
          active ? "bg-[#F3F3EF] text-[#141414]" : "text-slate-300 hover:text-white"
        }`}
      >
        {icon}
        <span>{label}</span>
      </button>
    );
  }

  function renderViewOptions() {
    const iconBtn =
      "inline-flex h-11 w-11 items-center justify-center rounded-lg text-slate-300 hover:bg-slate-700 hover:text-white sm:h-8 sm:w-8";
    const toggle = (on: boolean) =>
      `inline-flex min-h-[44px] items-center gap-1 rounded-lg px-2.5 font-semibold sm:min-h-[32px] ${
        on ? "bg-[#F3F3EF] text-[#141414]" : "text-slate-300 hover:text-white"
      }`;
    return (
      <>
        <button
          type="button"
          aria-label="Perkecil"
          onClick={() => setZoom((z) => clampZoom(z - 0.25))}
          className={iconBtn}
        >
          <Minus className="h-3.5 w-3.5" />
        </button>
        <span className="font-mono-data min-w-[44px] text-center text-[11px] font-semibold">
          {Math.round(zoom * 100)}%
        </span>
        <button
          type="button"
          aria-label="Perbesar"
          onClick={() => setZoom((z) => clampZoom(z + 0.25))}
          className={iconBtn}
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
        <button type="button" aria-label="Pas di layar" onClick={handleFitZoom} className={iconBtn}>
          <Maximize2 className="h-3.5 w-3.5" />
        </button>
        <span className="mx-0.5 h-4 w-px bg-slate-700" />
        <button
          type="button"
          aria-pressed={hideResolved}
          onClick={onToggleHideResolved}
          className={toggle(hideResolved)}
        >
          {hideResolved ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
          <span>{hideResolved ? "Tampilkan yang selesai" : "Sembunyikan yang selesai"}</span>
        </button>
        {canPeekPrevious && (
          <button
            type="button"
            aria-pressed={peekPreviousPins}
            onClick={onTogglePeekPrevious}
            className={toggle(peekPreviousPins)}
          >
            Intip Pin v1
          </button>
        )}
      </>
    );
  }
}
