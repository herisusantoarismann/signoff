"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import {
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Columns2,
  FileCheck2,
  Kanban,
  LayoutPanelLeft,
  ListTodo,
  MessageSquare,
  MoreHorizontal,
  Receipt,
  Share2,
  Upload,
} from "lucide-react";
import {
  DesignCanvas,
  type CanvasTool,
  type PendingPinInput,
} from "@/components/organisms/DesignCanvas";
import { KanbanBoard } from "@/components/organisms/KanbanBoard";
import { ConceptVoteBoard } from "@/components/organisms/ConceptVoteBoard";
import { ThreadSidebar } from "@/components/organisms/ThreadSidebar";
import { SignOffSeal } from "@/components/molecules/SignOffSeal";
import { PresenceAvatars, type PresenceMember } from "@/components/atoms/PresenceAvatars";
import { ConnectionBanner, type ConnectionState } from "@/components/atoms/ConnectionBanner";
import { ContractQuotaBadge } from "@/components/atoms/ContractQuotaBadge";
import { ChangeOrderBanner } from "@/components/molecules/ChangeOrderBanner";
import type {
  ChangeOrderModalTarget,
  ProposeChangeOrderInput,
} from "@/components/molecules/ChangeOrderModal";

const BeforeAfterSlider = dynamic(
  () => import("@/components/organisms/BeforeAfterSlider").then((m) => m.BeforeAfterSlider),
  { ssr: false }
);
const ApprovalDialog = dynamic(
  () => import("@/components/molecules/ApprovalDialog").then((m) => m.ApprovalDialog),
  { ssr: false }
);
const RecordApprovalDialog = dynamic(
  () => import("@/components/molecules/RecordApprovalDialog").then((m) => m.RecordApprovalDialog),
  { ssr: false }
);
const CopyWaSummaryModal = dynamic(
  () => import("@/components/molecules/CopyWaSummaryModal").then((m) => m.CopyWaSummaryModal),
  { ssr: false }
);
const ExportTasksModal = dynamic(
  () => import("@/components/molecules/ExportTasksModal").then((m) => m.ExportTasksModal),
  { ssr: false }
);
const PaymentPanelModal = dynamic(
  () => import("@/components/molecules/PaymentPanelModal").then((m) => m.PaymentPanelModal),
  { ssr: false }
);
const ShortcutHelpModal = dynamic(
  () => import("@/components/molecules/ShortcutHelpModal").then((m) => m.ShortcutHelpModal),
  { ssr: false }
);
const ConfirmDialog = dynamic(
  () => import("@/components/molecules/ConfirmDialog").then((m) => m.ConfirmDialog),
  { ssr: false }
);
const ChangeOrderModal = dynamic(
  () => import("@/components/molecules/ChangeOrderModal").then((m) => m.ChangeOrderModal),
  { ssr: false }
);
const SignOffCertificateModal = dynamic(
  () =>
    import("@/components/molecules/SignOffCertificateModal").then((m) => m.SignOffCertificateModal),
  { ssr: false }
);
import { useToast } from "@/components/providers/ToastProvider";
import { computeRevisionQuota, formatIdr } from "@/lib/future/contract-quota";
import { getDictionary, normalizeLocale } from "@/lib/i18n";
import { confirmNameMatches } from "@/lib/utils/names";
import { formatDeadlineDate, getDeadlineState } from "@/lib/utils/dates";
import type { RecordedVoiceNote } from "@/components/molecules/VoiceRecorderButton";
import type {
  ApprovalSource,
  PinRecord,
  PinScopeStatus,
  PinStatus,
  ReviewBundle,
} from "@/lib/domain/types";

interface ReviewWorkspaceProps {
  bundle: ReviewBundle;
  mode: "owner" | "client" | "demo";
  presenceMembers?: PresenceMember[];
  connectionState?: ConnectionState;
  latestBroadcastVersionLabel?: string | null;
  onDismissNewVersionBanner?: () => void;
  onCreatePin: (frameId: string, input: PendingPinInput) => Promise<PinRecord | void>;
  onSubmitDrafts?: () => Promise<{
    submittedCount: number;
    byVersion?: Record<string, number>;
    skippedByVersion?: Record<string, number>;
  } | void>;
  onChangePinStatus: (pinId: string, status: PinStatus) => Promise<void>;
  onChangePinScope?: (pinId: string, scopeStatus: PinScopeStatus) => Promise<void>;
  onTogglePinVote?: (pinId: string) => Promise<void>;
  onVoteConcept?: (versionId: string, frameId: string) => Promise<void>;
  onSelectConceptWinner?: (versionId: string, frameId: string) => Promise<void>;
  onVerifyPinFix?: (
    pinId: string,
    decision: "confirmed" | "rejected",
    comment?: string
  ) => Promise<void>;
  onProposeChangeOrder?: (input: ProposeChangeOrderInput) => Promise<void>;
  onRespondChangeOrder?: (
    changeOrderId: string,
    decision: "accepted" | "declined"
  ) => Promise<void>;
  onDeletePin: (pinId: string) => Promise<void>;
  onAddReply: (pinId: string, body: string, audio?: RecordedVoiceNote) => Promise<void>;
  onEditComment: (commentId: string, body: string) => Promise<void>;
  onDeleteComment: (commentId: string) => Promise<void>;
  onApproveVersion?: (versionId: string, confirmName: string) => Promise<void>;
  onRecordApproval?: (
    versionId: string,
    data: { clientName: string; source: ApprovalSource; note: string }
  ) => Promise<void>;
  onOpenUploadModal?: () => void;
  onOpenShareModal?: () => void;
  onSwitchVersionStatus?: (
    versionId: string,
    nextStatus: "in_review" | "changes_requested"
  ) => Promise<void>;
  onRenameFrame?: (versionId: string, frameId: string, title: string) => Promise<void>;
  onReorderFrames?: (versionId: string, orderedFrameIds: string[]) => Promise<void>;
  onRefreshBundle?: () => Promise<void>;
  topSlot?: React.ReactNode;
  initialFrameId?: string | null;
  initialPinId?: string | null;
}

export function ReviewWorkspace({
  bundle,
  mode,
  presenceMembers = [],
  connectionState = "connected",
  latestBroadcastVersionLabel = null,
  onDismissNewVersionBanner,
  onCreatePin,
  onSubmitDrafts,
  onChangePinStatus,
  onChangePinScope,
  onTogglePinVote,
  onVoteConcept,
  onSelectConceptWinner,
  onVerifyPinFix,
  onProposeChangeOrder,
  onRespondChangeOrder,
  onDeletePin,
  onAddReply,
  onEditComment,
  onDeleteComment,
  onApproveVersion,
  onRecordApproval,
  onOpenUploadModal,
  onOpenShareModal,
  onSwitchVersionStatus,
  onRenameFrame,
  onReorderFrames,
  onRefreshBundle,
  topSlot,
  initialFrameId,
  initialPinId,
}: ReviewWorkspaceProps) {
  const { showToast } = useToast();
  const isOwner = bundle.actor.role === "owner";
  const canEditDesign = isOwner && bundle.actor.teamRole !== "reviewer";
  const isPrimaryOwner = isOwner && (!bundle.actor.teamRole || bundle.actor.teamRole === "owner");

  const sortedVersions = useMemo(
    () => [...bundle.versions].sort((a, b) => a.version_number - b.version_number),
    [bundle.versions]
  );
  const latestVersion = sortedVersions[sortedVersions.length - 1] ?? null;

  const [activeVersionId, setActiveVersionId] = useState<string>(latestVersion?.id ?? "");
  const activeVersion = sortedVersions.find((v) => v.id === activeVersionId) ?? latestVersion;

  const versionFrames = useMemo(
    () =>
      bundle.frames
        .filter((f) => f.version_id === activeVersion?.id)
        .sort((a, b) => a.sort_order - b.sort_order),
    [bundle.frames, activeVersion?.id]
  );

  const [activeFrameId, setActiveFrameId] = useState<string>(
    initialFrameId || versionFrames[0]?.id || ""
  );
  const activeFrame = versionFrames.find((f) => f.id === activeFrameId) ?? versionFrames[0] ?? null;

  const [selectedPinId, setSelectedPinId] = useState<string | null>(initialPinId ?? null);
  const [focusTrigger, setFocusTrigger] = useState(0);
  const [tool, setTool] = useState<CanvasTool>("pin");
  const [viewMode, setViewMode] = useState<"canvas" | "kanban" | "concept">(
    activeVersion?.version_mode === "concept_vote" ? "concept" : "canvas"
  );
  const [hideResolved, setHideResolved] = useState(false);
  const [peekPrevious, setPeekPrevious] = useState(false);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);

  const [showCompare, setShowCompare] = useState(false);
  const [showWaModal, setShowWaModal] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [showCertificateModal, setShowCertificateModal] = useState(false);
  const [showApproveModal, setShowApproveModal] = useState(false);
  const [showRecordAccModal, setShowRecordAccModal] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [deletePinConfirmId, setDeletePinConfirmId] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState(false);
  const [moreActionsOpen, setMoreActionsOpen] = useState(false);
  const [renamingFrameId, setRenamingFrameId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [changeOrderTarget, setChangeOrderTarget] = useState<ChangeOrderModalTarget | null>(null);

  // Previous version matching frame for "Intip Pin v1"
  const previousVersion = activeVersion
    ? (sortedVersions.find((v) => v.version_number === activeVersion.version_number - 1) ?? null)
    : null;
  const previousMatchingFrame =
    previousVersion && activeFrame
      ? (bundle.frames.find(
          (f) => f.version_id === previousVersion.id && f.title === activeFrame.title
        ) ?? null)
      : null;
  const ghostPins = previousMatchingFrame
    ? bundle.pins.filter((p) => p.frame_id === previousMatchingFrame.id && p.submitted_at !== null)
    : [];

  const visibleAllPins = useMemo(
    () => (isOwner ? bundle.pins : bundle.pins.filter((p) => p.visibility !== "internal_team")),
    [bundle.pins, isOwner]
  );

  const framePins = useMemo(
    () => visibleAllPins.filter((p) => p.frame_id === activeFrame?.id),
    [visibleAllPins, activeFrame?.id]
  );

  const versionFrameIds = useMemo(() => new Set(versionFrames.map((f) => f.id)), [versionFrames]);
  const versionPins = useMemo(
    () => visibleAllPins.filter((p) => versionFrameIds.has(p.frame_id)),
    [visibleAllPins, versionFrameIds]
  );
  const selectedPin = useMemo(
    () => versionPins.find((p) => p.id === selectedPinId) ?? null,
    [versionPins, selectedPinId]
  );

  const quotaSummary = useMemo(
    () => computeRevisionQuota(bundle.project.contract_config, sortedVersions),
    [bundle.project.contract_config, sortedVersions]
  );
  const quotaLockedForClient = !isOwner && quotaSummary.isExhausted;

  const draftCount = bundle.pins.filter((p) => p.submitted_at === null).length;
  const isArchived = Boolean(bundle.project.archived_at);
  const isOlderVersion = Boolean(
    activeVersion && latestVersion && activeVersion.id !== latestVersion.id
  );
  const locked =
    isArchived || isOlderVersion || activeVersion?.status === "approved" || quotaLockedForClient;

  // Keep selected frame valid when switching versions
  useEffect(() => {
    if (versionFrames.length > 0 && !versionFrames.some((f) => f.id === activeFrameId)) {
      setActiveFrameId(versionFrames[0].id);
    }
  }, [versionFrames, activeFrameId]);

  // Warn before leaving if client has unsent draft pins
  useEffect(() => {
    if (isOwner || draftCount === 0) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [isOwner, draftCount]);

  // Desktop keyboard shortcuts (P, B, N, Shift+N, R, ?)
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const active = document.activeElement as HTMLElement | null;
      const tag = active?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || active?.isContentEditable)
        return;
      // Browser shortcuts (Ctrl/Cmd+R reload, Ctrl+P print, Ctrl+N new window) must not
      // resolve a pin or switch tools, and an open dialog owns the keyboard.
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      if (e.key === "?") {
        setShowShortcuts(true);
      } else if (e.key.toLowerCase() === "p" && !locked) {
        setTool("pin");
      } else if (e.key.toLowerCase() === "b" && !locked) {
        setTool("box");
      } else if (e.key.toLowerCase() === "n" && framePins.length > 0) {
        const idx = framePins.findIndex((p) => p.id === selectedPinId);
        const nextIdx = e.shiftKey
          ? idx <= 0
            ? framePins.length - 1
            : idx - 1
          : (idx + 1) % framePins.length;
        setSelectedPinId(framePins[nextIdx].id);
        setFocusTrigger((n) => n + 1);
      } else if (e.key.toLowerCase() === "r" && isOwner && !locked && selectedPinId) {
        void onChangePinStatus(selectedPinId, "resolved");
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [locked, framePins, selectedPinId, isOwner, onChangePinStatus]);

  const projectLocale = normalizeLocale(bundle.project.locale);
  const dict = getDictionary(projectLocale);
  const designatedApprover = bundle.project.final_approver_name?.trim() || null;
  const canViewerApprove =
    !designatedApprover || confirmNameMatches(bundle.actor.name, designatedApprover);

  const deadlineState = getDeadlineState(bundle.project.review_due_at);

  function handleSelectPin(pinId: string) {
    setSelectedPinId(pinId);
    setFocusTrigger((n) => n + 1);
    setMobileSheetOpen(true);
  }

  const secondaryActions: {
    key: string;
    label: string;
    icon: React.ReactNode;
    onClick: () => void;
  }[] = [
    ...(sortedVersions.length >= 2
      ? [
          {
            key: "compare",
            label: "Bandingkan",
            icon: <Columns2 className="h-3.5 w-3.5" />,
            onClick: () => setShowCompare(true),
          },
        ]
      : []),
    {
      key: "wa",
      label: "Copy WA",
      icon: <MessageSquare className="h-3.5 w-3.5" />,
      onClick: () => setShowWaModal(true),
    },
    ...(activeVersion
      ? [
          {
            key: "tasks",
            label: "Export Tugas",
            icon: <ListTodo className="h-3.5 w-3.5" />,
            onClick: () => setShowExportModal(true),
          },
          {
            key: "pdf",
            label: dict.workspace.exportPdfButton,
            icon: <FileCheck2 className="h-3.5 w-3.5" />,
            onClick: () => setShowCertificateModal(true),
          },
        ]
      : []),
    ...(mode !== "demo" && (isPrimaryOwner || (bundle.paymentInvoices?.length ?? 0) > 0)
      ? [
          {
            key: "payment",
            label: "Pembayaran",
            icon: <Receipt className="h-3.5 w-3.5" />,
            onClick: () => setShowPaymentModal(true),
          },
        ]
      : []),
    ...(isPrimaryOwner && onOpenShareModal
      ? [
          {
            key: "share",
            label: "Bagikan",
            icon: <Share2 className="h-3.5 w-3.5" />,
            onClick: onOpenShareModal,
          },
        ]
      : []),
    ...(isOwner &&
    !isOlderVersion &&
    !isArchived &&
    activeVersion?.status === "in_review" &&
    onRecordApproval
      ? [
          {
            key: "record",
            label: "Catat ACC",
            icon: <CheckCircle2 className="h-3.5 w-3.5" />,
            onClick: () => setShowRecordAccModal(true),
          },
        ]
      : []),
  ];

  /** Link the client can open: the review room (or the demo when running the sandbox). */
  function reviewUrlFor(shareToken: string): string {
    if (typeof window === "undefined") return "";
    const { origin, pathname } = window.location;
    if (pathname.startsWith("/demo")) return `${origin}/demo`;
    const customDomain = bundle.project.branding?.customDomain;
    return customDomain ? `https://${customDomain}/r/${shareToken}` : `${origin}/r/${shareToken}`;
  }

  async function handleCopyPinLink(pin: PinRecord) {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    url.searchParams.set("frame", pin.frame_id);
    url.searchParams.set("pin", pin.id);
    try {
      await navigator.clipboard.writeText(url.toString());
      showToast({ message: `Link Pin #${pin.pin_number} disalin`, tone: "success" });
    } catch {
      showToast({ message: "Gagal menyalin link.", tone: "error" });
    }
  }

  async function handleSubmitDraftsClick() {
    if (!onSubmitDrafts) return;
    setBusyAction(true);
    try {
      const res = await onSubmitDrafts();
      const count = res && "submittedCount" in res ? res.submittedCount : draftCount;
      const skipped = Object.entries((res && res.skippedByVersion) || {});
      if (skipped.length > 0) {
        const detail = skipped.map(([label, n]) => `${n} di ${label}`).join(", ");
        showToast({
          message: `${count} feedback terkirim. ${detail} tidak bisa dikirim karena versinya sudah di-ACC. Salin teksnya lalu taruh ulang di versi terbaru.`,
          tone: "error",
        });
      } else {
        showToast({ message: `${count} feedback berhasil dikirim.`, tone: "success" });
      }
    } catch {
      // The page already told the user why sending failed; the drafts stay as they are.
    } finally {
      setBusyAction(false);
    }
  }

  return (
    <div className="flex h-[100dvh] flex-col overflow-hidden bg-[#0F172A] text-[#F8FAFC]">
      {topSlot}
      <ConnectionBanner state={connectionState} />

      {/* Top Bar */}
      <header
        className="border-b border-slate-800 bg-[#111827] px-3 py-2 sm:px-4 sm:py-2.5"
        style={
          bundle.project.branding?.brandAccentColor
            ? { borderTop: `3px solid ${bundle.project.branding.brandAccentColor}` }
            : undefined
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-2 sm:gap-2.5">
            <Link
              href={mode === "owner" ? "/dashboard" : "/"}
              aria-label="Kembali"
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded p-1 hover:bg-slate-800 sm:min-h-[36px] sm:min-w-0"
            >
              {mode === "owner" && <ArrowLeft className="h-4 w-4 text-slate-300" />}
              {bundle.project.branding?.brandLogoUrl ? (
                <img
                  src={bundle.project.branding.brandLogoUrl}
                  alt={bundle.project.studio_name || "Studio"}
                  className="h-5 max-w-[120px] object-contain"
                />
              ) : (
                <img src="/brand/signoff-mark-inverse.svg" alt="SignOff" className="h-5 w-5" />
              )}
            </Link>

            <strong className="max-w-[140px] truncate text-sm font-bold sm:max-w-[220px] lg:max-w-xs">
              {bundle.project.title}
            </strong>

            <div className="flex max-w-full items-center gap-1 overflow-x-auto">
              {sortedVersions.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setActiveVersionId(v.id)}
                  aria-pressed={v.id === activeVersion?.id}
                  aria-label={v.status === "approved" ? `${v.label}, sudah ACC` : v.label}
                  className={`font-mono-data inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded px-2.5 text-xs font-semibold sm:min-h-[30px] sm:min-w-0 ${
                    v.id === activeVersion?.id
                      ? "bg-[#F3F3EF] text-[#141414]"
                      : "border border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500"
                  }`}
                >
                  {v.label}
                  {v.status === "approved" && (
                    <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
                  )}
                </button>
              ))}
            </div>

            <PresenceAvatars members={presenceMembers} />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <div
              role="group"
              aria-label="Mode tampilan"
              className="inline-flex items-center rounded border border-slate-700 bg-slate-900 p-0.5 text-[11px] font-semibold"
            >
              <button
                type="button"
                aria-pressed={viewMode === "canvas"}
                onClick={() => setViewMode("canvas")}
                className={`inline-flex min-h-[28px] items-center gap-1 rounded px-2 ${
                  viewMode === "canvas"
                    ? "bg-[#F3F3EF] text-[#141414]"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                <LayoutPanelLeft className="h-3 w-3" aria-hidden="true" />
                <span>{dict.workspace.canvasMode}</span>
              </button>
              <button
                type="button"
                aria-pressed={viewMode === "kanban"}
                onClick={() => setViewMode("kanban")}
                className={`inline-flex min-h-[28px] items-center gap-1 rounded px-2 ${
                  viewMode === "kanban"
                    ? "bg-[#F3F3EF] text-[#141414]"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                <Kanban className="h-3 w-3" aria-hidden="true" />
                <span>{dict.workspace.kanbanMode}</span>
              </button>
              {activeVersion?.version_mode === "concept_vote" && (
                <button
                  type="button"
                  aria-pressed={viewMode === "concept"}
                  onClick={() => setViewMode("concept")}
                  className={`inline-flex min-h-[28px] items-center gap-1 rounded px-2 ${
                    viewMode === "concept"
                      ? "bg-[#F3F3EF] text-[#141414]"
                      : "text-slate-300 hover:text-white"
                  }`}
                >
                  <span>{projectLocale === "en" ? "Concept Vote" : "Voting A/B"}</span>
                </button>
              )}
            </div>

            {/* Secondary actions: inline on tablet/desktop, behind "⋯" on phones */}
            <div className="hidden items-center gap-1.5 sm:flex">
              {secondaryActions.map((a) => (
                <button
                  key={a.key}
                  type="button"
                  onClick={a.onClick}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded border border-slate-700 bg-slate-900 px-2.5 text-xs font-semibold text-slate-200 hover:border-slate-500"
                >
                  {a.icon}
                  <span>{a.label}</span>
                </button>
              ))}
            </div>
            {secondaryActions.length > 0 && (
              <div className="relative sm:hidden">
                <button
                  type="button"
                  aria-label="Aksi lainnya"
                  aria-expanded={moreActionsOpen}
                  onClick={() => setMoreActionsOpen((v) => !v)}
                  className="inline-flex h-11 w-11 items-center justify-center rounded border border-slate-700 bg-slate-900 text-slate-200"
                >
                  <MoreHorizontal className="h-4 w-4" />
                </button>
                {moreActionsOpen && (
                  <div
                    role="menu"
                    className="absolute top-12 left-0 z-50 w-56 overflow-hidden rounded-lg border border-slate-700 bg-[#1E293B] py-1 shadow-2xl"
                  >
                    {secondaryActions.map((a) => (
                      <button
                        key={a.key}
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setMoreActionsOpen(false);
                          a.onClick();
                        }}
                        className="flex min-h-[44px] w-full items-center gap-2.5 px-4 text-left text-sm font-semibold text-slate-100 hover:bg-slate-700"
                      >
                        {a.icon}
                        {a.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {isOwner ? (
              <>
                {canEditDesign && onOpenUploadModal && !isArchived && (
                  <button
                    type="button"
                    onClick={onOpenUploadModal}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded bg-[#F3F3EF] px-3 text-xs font-bold text-[#141414] hover:bg-white sm:min-h-[34px]"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>Upload versi baru</span>
                  </button>
                )}
              </>
            ) : (
              !isOlderVersion &&
              !isArchived &&
              activeVersion &&
              (activeVersion.status === "approved" ? (
                // A state, not an action: the seal below carries the record.
                <span className="inline-flex min-h-[34px] items-center gap-1.5 px-1 text-xs font-semibold text-slate-200">
                  <span aria-hidden="true" className="h-2 w-2 rounded-full bg-[#10B981]" />
                  Sudah ACC
                </span>
              ) : (
                // Phones get this action in the bottom bar (thumb reach); see peekAction below.
                <div className="hidden items-center gap-2 md:inline-flex">
                  {designatedApprover && !canViewerApprove && (
                    <span
                      data-testid="designated-approver-pill"
                      className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-slate-300"
                    >
                      {dict.workspace.designatedApproverPrefix}:{" "}
                      <strong className="text-white">{designatedApprover}</strong>
                    </span>
                  )}
                  <button
                    type="button"
                    title={!canViewerApprove ? dict.workspace.approverRestrictedHint : undefined}
                    disabled={activeVersion.status !== "in_review" || !canViewerApprove}
                    onClick={() => setShowApproveModal(true)}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded bg-[#F3F3EF] px-4 text-sm font-bold text-[#141414] transition hover:bg-white disabled:opacity-40"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Approve {activeVersion.label}
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
        {quotaSummary.configured && (
          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-1.5">
            <ContractQuotaBadge summary={quotaSummary} variant="dark" />
            <div className="flex flex-wrap items-center gap-2">
              {quotaSummary.extraRoundPriceIdr !== null && quotaSummary.includedRounds !== null && (
                <span className="font-mono-data text-[11px] text-slate-400">
                  Tambahan revisi: {formatIdr(quotaSummary.extraRoundPriceIdr)}/ronde
                </span>
              )}
              {isOwner &&
                !isArchived &&
                onProposeChangeOrder &&
                quotaSummary.includedRounds !== null && (
                  <button
                    type="button"
                    onClick={() =>
                      setChangeOrderTarget({
                        kind: "extra_round",
                        defaultAmountIdr: quotaSummary.extraRoundPriceIdr,
                      })
                    }
                    className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] font-semibold text-slate-200 hover:border-slate-500 hover:text-white"
                  >
                    + Tambah Putaran Revisi
                  </button>
                )}
            </div>
          </div>
        )}
      </header>

      {/* Banners */}
      {latestBroadcastVersionLabel && (
        <div className="flex items-center justify-between bg-slate-800 px-4 py-2 text-xs text-slate-100">
          <span>
            Versi baru <strong className="font-mono-data">{latestBroadcastVersionLabel}</strong>{" "}
            sudah tersedia.
          </span>
          <div className="flex gap-2">
            {latestVersion && (
              <button
                type="button"
                onClick={() => {
                  setActiveVersionId(latestVersion.id);
                  onDismissNewVersionBanner?.();
                }}
                className="rounded bg-[#F3F3EF] px-2.5 py-1 font-semibold text-[#141414]"
              >
                Lihat {latestVersion.label}
              </button>
            )}
            <button
              type="button"
              onClick={onDismissNewVersionBanner}
              className="text-slate-400 hover:text-white"
            >
              Nanti
            </button>
          </div>
        </div>
      )}

      {deadlineState !== "none" &&
        activeVersion?.status !== "approved" &&
        bundle.project.review_due_at && (
          <div
            className={`flex items-center justify-between px-4 py-1.5 text-xs ${
              deadlineState === "soon" || deadlineState === "past"
                ? "bg-amber-100 text-amber-900"
                : "border-b border-slate-800 bg-slate-900 text-slate-300"
            }`}
          >
            <span>
              {deadlineState === "past"
                ? "Tenggat review sudah lewat"
                : `Mohon review sebelum ${formatDeadlineDate(bundle.project.review_due_at)}`}
            </span>
            <span className="font-mono-data">{activeVersion?.label}</span>
          </div>
        )}

      {isArchived && (
        <div className="bg-slate-800 px-4 py-2 text-xs text-slate-200">
          Proyek ini sudah diarsip — mode lihat saja (read-only).
        </div>
      )}

      {quotaLockedForClient &&
        !isArchived &&
        !isOlderVersion &&
        activeVersion?.status !== "approved" && (
          <div
            data-testid="quota-exhausted-banner"
            className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/30 bg-amber-950/70 px-4 py-2 text-xs text-amber-100"
          >
            <span>
              Kuota revisi kontrak sudah habis (0 / {quotaSummary.includedRounds}). Penambahan pin
              baru dikunci — kamu tetap bisa membalas pin yang ada atau klik{" "}
              <strong className="font-semibold text-white">
                Approve {activeVersion?.label ?? ""}
              </strong>{" "}
              jika desain sudah sesuai.
              {quotaSummary.extraRoundPriceIdr !== null &&
                ` Tambahan putaran revisi: ${formatIdr(quotaSummary.extraRoundPriceIdr)}/ronde.`}
            </span>
          </div>
        )}

      <ChangeOrderBanner
        changeOrders={bundle.changeOrders ?? []}
        actorRole={bundle.actor.role}
        isArchived={isArchived}
        onRespond={onRespondChangeOrder}
      />

      {activeVersion?.status === "approved" && (
        <SignOffSeal
          version={activeVersion}
          projectTitle={bundle.project.title}
          reviewUrl={reviewUrlFor(bundle.project.share_token)}
          nextStepHint={
            isOwner
              ? "Ada perubahan lanjutan? Upload versi baru."
              : `Ada perubahan lanjutan? Hubungi desainer untuk v${(latestVersion?.version_number ?? 1) + 1}.`
          }
          onCopied={() =>
            showToast({ message: "Bukti ACC disalin. Tempel di WhatsApp.", tone: "success" })
          }
          onCopyFailed={() => showToast({ message: "Gagal menyalin. Coba lagi.", tone: "error" })}
          onOpenCertificate={() => setShowCertificateModal(true)}
        />
      )}

      {isOlderVersion && activeVersion?.status !== "approved" && latestVersion && (
        <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900 px-4 py-2 text-xs text-slate-300">
          <span>
            Kamu sedang melihat versi lama (
            <span className="font-mono-data">{activeVersion?.label}</span>, read-only).
          </span>
          <button
            type="button"
            onClick={() => setActiveVersionId(latestVersion.id)}
            className="rounded border border-slate-600 px-2.5 py-1 font-semibold text-white"
          >
            Lihat versi terbaru ({latestVersion.label})
          </button>
        </div>
      )}

      {/* Main Split Area */}
      <div className="relative flex min-h-0 flex-1 flex-col md:flex-row">
        {viewMode === "concept" && activeVersion?.version_mode === "concept_vote" ? (
          <ConceptVoteBoard
            version={activeVersion}
            frames={versionFrames}
            conceptVotes={bundle.conceptVotes ?? []}
            actorRole={bundle.actor.role}
            locked={locked}
            locale={projectLocale}
            onVoteConcept={onVoteConcept ?? (async () => {})}
            onSelectWinner={onSelectConceptWinner}
            onInspectFrame={(frameId) => {
              setActiveFrameId(frameId);
              setViewMode("canvas");
            }}
          />
        ) : viewMode === "kanban" ? (
          <KanbanBoard
            pins={versionPins}
            frames={versionFrames}
            actorRole={bundle.actor.role}
            locked={locked}
            locale={projectLocale}
            onSelectPinInCanvas={(frameId, pinId) => {
              setActiveFrameId(frameId);
              setSelectedPinId(pinId);
              setViewMode("canvas");
              setFocusTrigger((n) => n + 1);
            }}
            onChangePinStatus={onChangePinStatus}
            onTogglePinVote={onTogglePinVote}
          />
        ) : (
          <div className="flex min-h-0 min-w-0 flex-1 flex-col lg:flex-row">
            {/* Frame Rail: top horizontal strip on mobile/tablet, left column on desktop (lg+) */}
            {versionFrames.length > 0 && (
              <aside
                aria-label="Daftar frame"
                className="flex shrink-0 gap-2 overflow-x-auto border-b border-slate-800 bg-[#131C2E] p-2 sm:p-2.5 lg:w-44 lg:flex-col lg:overflow-y-auto lg:border-r lg:border-b-0"
              >
                <div className="hidden items-center justify-between px-1 text-[11px] font-semibold text-slate-400 lg:flex">
                  <span>FRAMES ({activeVersion?.label})</span>
                  {isOwner &&
                    activeVersion &&
                    activeVersion.status !== "approved" &&
                    onSwitchVersionStatus && (
                      <button
                        type="button"
                        onClick={() =>
                          onSwitchVersionStatus(
                            activeVersion.id,
                            activeVersion.status === "changes_requested"
                              ? "in_review"
                              : "changes_requested"
                          )
                        }
                        className="min-h-[28px] rounded border border-slate-600 px-2 text-[11px] font-semibold text-slate-200 hover:border-slate-400"
                      >
                        {activeVersion.status === "changes_requested"
                          ? "Kembali ke review"
                          : "Minta revisi"}
                      </button>
                    )}
                </div>
                {versionFrames.map((fr, idx) => {
                  const openCount = bundle.pins.filter(
                    (p) => p.frame_id === fr.id && p.submitted_at !== null && p.status === "open"
                  ).length;
                  const isActive = fr.id === activeFrame?.id;
                  const canManage = isOwner && Boolean(activeVersion) && isActive;
                  const move = (delta: number) => {
                    if (!activeVersion || !onReorderFrames) return;
                    const ids = versionFrames.map((f) => f.id);
                    const target = idx + delta;
                    if (target < 0 || target >= ids.length) return;
                    [ids[idx], ids[target]] = [ids[target], ids[idx]];
                    void onReorderFrames(activeVersion.id, ids);
                  };
                  return (
                    <div
                      key={fr.id}
                      className={`w-32 shrink-0 rounded border p-1.5 transition sm:w-36 lg:w-full ${
                        isActive
                          ? "border-[#F3F3EF] bg-[#1E293B]"
                          : "border-slate-800 bg-slate-900 hover:border-slate-600"
                      }`}
                    >
                      <button
                        type="button"
                        aria-current={isActive ? "true" : undefined}
                        onClick={() => setActiveFrameId(fr.id)}
                        className="block w-full text-left"
                      >
                        {fr.media_type === "video" ? (
                          <video
                            src={fr.signed_url || fr.image_path}
                            muted
                            preload="metadata"
                            className="mb-1 h-12 w-full rounded bg-black object-cover sm:h-14 lg:mb-1.5 lg:h-16"
                          />
                        ) : (
                          <img
                            // Small preview when available: a phone on mobile data should not download
                            // every full-size frame (up to 10 MB each) just to show the rail.
                            src={fr.thumb_url || fr.signed_url || fr.image_path}
                            loading="lazy"
                            decoding="async"
                            alt=""
                            className="mb-1 h-12 w-full rounded object-cover sm:h-14 lg:mb-1.5 lg:h-16"
                          />
                        )}
                        {renamingFrameId !== fr.id && (
                          <>
                            <span className="block truncate text-[11px] font-semibold text-slate-100">
                              {fr.title}
                            </span>
                            <span className="font-mono-data block text-[11px] text-slate-400">
                              {fr.media_type === "video"
                                ? "VIDEO · "
                                : fr.media_type === "pdf_page" && fr.frame_meta?.pageNumber
                                  ? `PDF Hal ${String(fr.frame_meta.pageNumber)} · `
                                  : ""}
                              {openCount} open
                            </span>
                          </>
                        )}
                      </button>

                      {renamingFrameId === fr.id && activeVersion && onRenameFrame && (
                        <form
                          onSubmit={async (e) => {
                            e.preventDefault();
                            const next = renameDraft.trim();
                            if (next && next !== fr.title) {
                              await onRenameFrame(activeVersion.id, fr.id, next.slice(0, 120));
                            }
                            setRenamingFrameId(null);
                          }}
                          className="mt-1 flex flex-col gap-1"
                        >
                          <input
                            autoFocus
                            aria-label="Nama frame"
                            value={renameDraft}
                            maxLength={120}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Escape") setRenamingFrameId(null);
                            }}
                            className="w-full rounded border border-slate-500 bg-slate-950 px-1.5 py-1 text-[11px] text-white focus:border-white focus:outline-none"
                          />
                          <div className="flex gap-1">
                            <button
                              type="submit"
                              className="min-h-[28px] flex-1 rounded bg-[#F3F3EF] text-[11px] font-semibold text-[#141414]"
                            >
                              Simpan
                            </button>
                            <button
                              type="button"
                              onClick={() => setRenamingFrameId(null)}
                              className="min-h-[28px] flex-1 rounded border border-slate-600 text-[11px] font-semibold text-slate-200"
                            >
                              Batal
                            </button>
                          </div>
                        </form>
                      )}

                      {canManage && renamingFrameId !== fr.id && (
                        <div className="mt-1 flex items-center gap-1">
                          {onRenameFrame && (
                            <button
                              type="button"
                              onClick={() => {
                                setRenameDraft(fr.title);
                                setRenamingFrameId(fr.id);
                              }}
                              className="min-h-[28px] flex-1 rounded border border-slate-600 px-1 text-[11px] font-semibold text-slate-200 hover:border-slate-400"
                            >
                              Ubah nama
                            </button>
                          )}
                          {onReorderFrames && versionFrames.length > 1 && (
                            <>
                              <button
                                type="button"
                                aria-label={`Pindahkan ${fr.title} lebih awal`}
                                disabled={idx === 0}
                                onClick={() => move(-1)}
                                className="inline-flex h-7 w-7 items-center justify-center rounded border border-slate-600 text-slate-200 disabled:opacity-30"
                              >
                                <ChevronLeft
                                  className="h-3.5 w-3.5 lg:rotate-90"
                                  aria-hidden="true"
                                />
                              </button>
                              <button
                                type="button"
                                aria-label={`Pindahkan ${fr.title} lebih akhir`}
                                disabled={idx === versionFrames.length - 1}
                                onClick={() => move(1)}
                                className="inline-flex h-7 w-7 items-center justify-center rounded border border-slate-600 text-slate-200 disabled:opacity-30"
                              >
                                <ChevronRight
                                  className="h-3.5 w-3.5 lg:rotate-90"
                                  aria-hidden="true"
                                />
                              </button>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </aside>
            )}

            {/* Canvas */}
            {versionFrames.length === 0 && isOwner && onOpenUploadModal ? (
              <div className="canvas-grid-bg flex flex-1 flex-col items-center justify-center p-8 text-center">
                <h2 className="text-lg font-bold text-white">Belum ada desain diunggah</h2>
                <p className="mt-1 max-w-sm text-sm text-slate-300">
                  Unggah screenshot atau mockup PNG/JPG/WebP (bisa drag-drop atau Ctrl+V) untuk
                  mulai menerima feedback.
                </p>
                <button
                  type="button"
                  onClick={onOpenUploadModal}
                  className="mt-4 inline-flex min-h-[42px] items-center gap-2 rounded bg-[#F3F3EF] px-4 text-sm font-bold text-[#141414]"
                >
                  <Upload className="h-4 w-4" /> Upload versi pertama (v1)
                </button>
              </div>
            ) : (
              <DesignCanvas
                frame={activeFrame}
                pins={framePins}
                ghostPins={ghostPins}
                selectedPinId={selectedPinId}
                locked={locked}
                lockedReason={isOwner ? "Langsung tayang" : "Disimpan ke Draft"}
                tool={tool}
                onToolChange={setTool}
                hideResolved={hideResolved}
                onToggleHideResolved={() => setHideResolved((v) => !v)}
                peekPreviousPins={peekPrevious}
                canPeekPrevious={Boolean(previousMatchingFrame)}
                onTogglePeekPrevious={() => setPeekPrevious((v) => !v)}
                onSelectPin={handleSelectPin}
                actorRole={bundle.actor.role}
                locale={projectLocale}
                onVerifyPinFix={onVerifyPinFix}
                onCreatePin={async (input) => {
                  if (!activeFrame) return;
                  const created = await onCreatePin(activeFrame.id, input);
                  if (created) {
                    setSelectedPinId(created.id);
                  }
                }}
                focusTrigger={focusTrigger}
              />
            )}
          </div>
        )}

        {/* Thread Sidebar & Mobile Bottom Sheet */}
        <ThreadSidebar
          pins={framePins}
          activities={bundle.activities}
          versionNotes={activeVersion?.notes || ""}
          versionLabel={activeVersion?.label || "v1"}
          actorRole={bundle.actor.role}
          actorTeamRole={bundle.actor.teamRole}
          actorGuestId={bundle.actor.guestId}
          locked={locked}
          selectedPinId={selectedPinId}
          onSelectPin={handleSelectPin}
          onCopyPinLink={handleCopyPinLink}
          onChangePinStatus={onChangePinStatus}
          onChangePinScope={onChangePinScope}
          onTogglePinVote={onTogglePinVote}
          onOpenProposeChangeOrder={
            isOwner && onProposeChangeOrder
              ? (pin) => setChangeOrderTarget({ kind: "out_of_scope_pin", pin })
              : undefined
          }
          changeOrders={bundle.changeOrders ?? []}
          onDeletePin={(pinId) => {
            const target = framePins.find((p) => p.id === pinId);
            if (target && target.submitted_at === null) {
              // Drafts go without confirmation; a failure was already shown by the page.
              return onDeletePin(pinId).catch(() => undefined);
            }
            setDeletePinConfirmId(pinId);
          }}
          onAddReply={onAddReply}
          onEditComment={onEditComment}
          onDeleteComment={onDeleteComment}
          draftCount={draftCount}
          submittingDrafts={busyAction}
          onSubmitDrafts={handleSubmitDraftsClick}
          mobileSheetOpen={mobileSheetOpen}
          onToggleMobileSheet={() => setMobileSheetOpen((v) => !v)}
          peekAction={
            !isOwner &&
            onApproveVersion &&
            !isOlderVersion &&
            !isArchived &&
            activeVersion?.status === "in_review" ? (
              <button
                type="button"
                onClick={() => setShowApproveModal(true)}
                className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded bg-[#141414] px-4 text-sm font-bold text-[#F3F3EF]"
              >
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                Approve {activeVersion.label}
              </button>
            ) : null
          }
        />
      </div>

      {/* Overlays (mounted & fetched on demand to keep workspace JS lean) */}
      {showCompare && (
        <BeforeAfterSlider
          open={showCompare}
          versions={sortedVersions}
          frames={bundle.frames}
          initialFrameTitle={activeFrame?.title}
          locale={projectLocale}
          onClose={() => setShowCompare(false)}
        />
      )}

      {showCertificateModal && (
        <SignOffCertificateModal
          open={showCertificateModal}
          projectTitle={bundle.project.title}
          studioName={bundle.project.studio_name}
          clientName={bundle.project.client_name}
          locale={projectLocale}
          contractConfig={bundle.project.contract_config}
          versions={sortedVersions}
          activeVersion={activeVersion}
          frames={bundle.frames}
          pins={bundle.pins}
          changeOrders={bundle.changeOrders ?? []}
          onClose={() => setShowCertificateModal(false)}
        />
      )}

      {showWaModal && (
        <CopyWaSummaryModal
          open={showWaModal}
          projectTitle={bundle.project.title}
          versionLabel={activeVersion?.label ?? "v1"}
          reviewUrl={reviewUrlFor(bundle.project.share_token)}
          pins={versionPins}
          frames={versionFrames}
          onClose={() => setShowWaModal(false)}
          onCopied={() =>
            showToast({ message: "Ringkasan disalin ke clipboard.", tone: "success" })
          }
        />
      )}

      {showExportModal && activeVersion && (
        <ExportTasksModal
          open={showExportModal}
          projectId={bundle.project.id}
          projectTitle={bundle.project.title}
          shareToken={bundle.project.share_token}
          versionId={activeVersion.id}
          versionLabel={activeVersion.label}
          mode={mode}
          frames={versionFrames}
          pins={versionPins}
          selectedPin={selectedPin}
          onClose={() => setShowExportModal(false)}
          onNotified={(message, tone) => showToast({ message, tone })}
        />
      )}

      {showPaymentModal && (
        <PaymentPanelModal
          open={showPaymentModal}
          projectId={bundle.project.id}
          shareToken={bundle.project.share_token}
          mode={mode}
          defaultAmountIdr={quotaSummary.contractAmountIdr ?? undefined}
          paymentOptions={bundle.paymentOptions ?? []}
          invoices={bundle.paymentInvoices ?? []}
          onClose={() => setShowPaymentModal(false)}
          onChanged={onRefreshBundle}
          onNotified={(message, tone) => showToast({ message, tone })}
        />
      )}

      {showApproveModal && activeVersion && onApproveVersion && (
        <ApprovalDialog
          open={showApproveModal}
          versionLabel={activeVersion.label}
          actorName={bundle.actor.name}
          unsentDraftCount={draftCount}
          frameCount={versionFrames.length}
          openPinCount={
            versionPins.filter((p) => p.submitted_at !== null && p.status === "open").length
          }
          busy={busyAction}
          onClose={() => setShowApproveModal(false)}
          onSendDraftsFirst={
            onSubmitDrafts
              ? async () => {
                  await handleSubmitDraftsClick();
                }
              : undefined
          }
          onConfirm={async (confirmName) => {
            setBusyAction(true);
            try {
              await onApproveVersion(activeVersion.id, confirmName);
              setShowApproveModal(false);
              showToast({ message: `${activeVersion.label} resmi di-ACC!`, tone: "success" });
            } catch {
              // Error toast comes from the page; keep the dialog open so the client can retry.
            } finally {
              setBusyAction(false);
            }
          }}
        />
      )}

      {showRecordAccModal && activeVersion && onRecordApproval && (
        <RecordApprovalDialog
          open={showRecordAccModal}
          defaultClientName={bundle.project.client_name}
          busy={busyAction}
          onClose={() => setShowRecordAccModal(false)}
          onConfirm={async (data) => {
            setBusyAction(true);
            try {
              await onRecordApproval(activeVersion.id, data);
              setShowRecordAccModal(false);
              showToast({ message: "Catatan ACC klien disimpan.", tone: "success" });
            } catch {
              // Error toast comes from the page; keep the dialog open to retry.
            } finally {
              setBusyAction(false);
            }
          }}
        />
      )}

      {deletePinConfirmId && (
        <ConfirmDialog
          open={Boolean(deletePinConfirmId)}
          title="Hapus pin ini?"
          description="Pin beserta seluruh komentar di dalamnya akan dihapus permanen dan dicatat di timeline."
          confirmLabel="Hapus pin"
          destructive
          busy={busyAction}
          onCancel={() => setDeletePinConfirmId(null)}
          onConfirm={async () => {
            if (!deletePinConfirmId) return;
            setBusyAction(true);
            try {
              await onDeletePin(deletePinConfirmId);
              setDeletePinConfirmId(null);
              showToast({ message: "Pin dihapus.", tone: "info" });
            } catch {
              // Error toast comes from the page.
            } finally {
              setBusyAction(false);
            }
          }}
        />
      )}

      {showShortcuts && (
        <ShortcutHelpModal
          open={showShortcuts}
          isOwner={isOwner}
          onClose={() => setShowShortcuts(false)}
        />
      )}

      {changeOrderTarget && onProposeChangeOrder && (
        <ChangeOrderModal
          open={Boolean(changeOrderTarget)}
          target={changeOrderTarget}
          busy={busyAction}
          onClose={() => setChangeOrderTarget(null)}
          onConfirm={async (input) => {
            setBusyAction(true);
            try {
              await onProposeChangeOrder(input);
              setChangeOrderTarget(null);
              showToast({ message: "Pengajuan biaya tambahan dikirim ke klien.", tone: "success" });
            } catch {
              // Page already toasted the error; keep modal open so user doesn't lose input.
            } finally {
              setBusyAction(false);
            }
          }}
        />
      )}
    </div>
  );
}
