"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { RotateCcw, Sparkles } from "lucide-react";
import { ReviewWorkspace } from "@/components/templates/ReviewWorkspace";
import { LocaleToggle } from "@/components/atoms/LocaleToggle";
import { useLocale } from "@/components/providers/LocaleProvider";
import { useToast } from "@/components/providers/ToastProvider";
import { WorkspaceSkeleton } from "@/components/atoms/WorkspaceSkeleton";
import {
  DEMO_CHANNEL_NAME,
  demoAddReply,
  demoApproveVersion,
  demoChangePinScope,
  demoChangePinStatus,
  demoCreatePin,
  demoDeleteComment,
  demoDeletePin,
  demoEditComment,
  demoProposeChangeOrder,
  demoRecordApproval,
  demoRenameFrame,
  demoReorderFrames,
  demoRespondChangeOrder,
  demoSubmitDrafts,
  demoSwitchVersionStatus,
  demoTogglePinVote,
  demoUploadVersion,
  demoVerifyPinFix,
  demoVoteConcept,
  demoSelectConceptWinner,
  loadDemoBundle,
  resetDemoBundle,
} from "@/lib/demo/demo-store";
import type { PendingPinInput } from "@/components/organisms/DesignCanvas";
import type { PresenceMember } from "@/components/atoms/PresenceAvatars";
import type {
  ApprovalSource,
  PinRecord,
  PinScopeStatus,
  PinStatus,
  ReviewActor,
  ReviewBundle,
} from "@/lib/domain/types";
import type { ProposeChangeOrderInput } from "@/components/molecules/ChangeOrderModal";
import { VersionUploadModal } from "@/components/molecules/VersionUploadModal";
import { SharePanel } from "@/components/molecules/SharePanel";
import { buildReleaseNotesForNextUpload } from "@/lib/utils/release-notes";
import type { VersionUploadInput } from "@/lib/upload/upload-client";

function DemoWorkspaceInner() {
  const searchParams = useSearchParams();
  const { showToast } = useToast();
  const { locale, setLocale } = useLocale();

  const initialFrameId = searchParams.get("frame");
  const initialPinId = searchParams.get("pin");

  const [role, setRole] = useState<"client" | "owner">("client");
  const [bundle, setBundle] = useState<ReviewBundle | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);

  useEffect(() => {
    setBundle(loadDemoBundle(role));
  }, [role]);

  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    let channel: BroadcastChannel;
    try {
      channel = new BroadcastChannel(DEMO_CHANNEL_NAME);
    } catch {
      return;
    }

    channel.onmessage = (event) => {
      if (event.data?.type === "demo_sync" && event.data?.payload) {
        const actor: ReviewActor =
          role === "owner"
            ? { role: "owner", name: "Raka — Studio Senja", ownerId: "demo-owner-studio-senja" }
            : { role: "client", name: "Budi — KopiKita", guestId: "demo-guest-budi" };
        setBundle({
          ...(event.data.payload as Omit<ReviewBundle, "actor">),
          actor,
        });
      }
    };

    return () => {
      channel.close();
    };
  }, [role]);

  if (!bundle) {
    return <WorkspaceSkeleton label="Memuat demo interaktif SignOff" />;
  }

  const presenceMembers: PresenceMember[] = [
    { key: "demo-client", actorName: "Budi — KopiKita", role: "client" },
    { key: "demo-owner", actorName: "Raka — Studio Senja", role: "owner" },
  ];

  async function handleCreatePin(frameId: string, input: PendingPinInput): Promise<PinRecord> {
    if (!bundle) throw new Error("Demo belum siap.");
    try {
      const res = demoCreatePin(bundle, frameId, input);
      setBundle(res.bundle);
      return res.created;
    } catch (err) {
      showToast({
        message: err instanceof Error ? err.message : "Gagal menaruh pin.",
        tone: "error",
      });
      throw err;
    }
  }

  async function handleSubmitDrafts() {
    if (!bundle) return { submittedCount: 0 };
    const res = demoSubmitDrafts(bundle);
    setBundle(res.bundle);
    return { submittedCount: res.submittedCount };
  }

  /** Applies a demo change, showing why it was refused (e.g. a locked version). */
  function runClientAction(action: () => ReviewBundle, fallback: string, rethrow = false) {
    try {
      setBundle(action());
    } catch (err) {
      showToast({ message: err instanceof Error ? err.message : fallback, tone: "error" });
      if (rethrow) throw err;
    }
  }

  async function handleChangePinStatus(pinId: string, status: PinStatus) {
    if (!bundle) return;
    runClientAction(
      () => demoChangePinStatus(bundle, pinId, status),
      "Gagal memperbarui status pin."
    );
  }

  async function handleDeletePin(pinId: string) {
    if (!bundle) return;
    // Rejects on failure so the workspace does not report "Pin dihapus.".
    runClientAction(() => demoDeletePin(bundle, pinId), "Gagal menghapus pin.", true);
  }

  async function handleAddReply(
    pinId: string,
    body: string,
    audio?: { blob: Blob; durationSec: number; previewUrl: string }
  ) {
    if (!bundle) return;
    runClientAction(
      () => demoAddReply(bundle, pinId, body, audio),
      "Gagal mengirim balasan.",
      true
    );
  }

  async function handleEditComment(commentId: string, body: string) {
    if (!bundle) return;
    runClientAction(
      () => demoEditComment(bundle, commentId, body),
      "Gagal mengedit komentar.",
      true
    );
  }

  async function handleDeleteComment(commentId: string) {
    if (!bundle) return;
    runClientAction(() => demoDeleteComment(bundle, commentId), "Gagal menghapus komentar.");
  }

  async function handleApproveVersion(versionId: string, confirmName: string) {
    if (!bundle) return;
    // The success toast comes from ReviewWorkspace; failures are shown here and rethrown so
    // the approval dialog stays open.
    runClientAction(
      () => demoApproveVersion(bundle, versionId, confirmName),
      "Gagal menyetujui versi.",
      true
    );
  }

  // ----- Owner ("Sebagai Desainer") actions, all local to this browser -----
  function runOwnerAction(action: () => ReviewBundle, success?: string) {
    try {
      setBundle(action());
      if (success) showToast({ message: success, tone: "success" });
    } catch (err) {
      showToast({
        message: err instanceof Error ? err.message : "Aksi demo gagal.",
        tone: "error",
      });
      throw err;
    }
  }

  async function handleRecordApproval(
    versionId: string,
    data: { clientName: string; source: ApprovalSource; note: string }
  ) {
    if (!bundle) return;
    runOwnerAction(() => demoRecordApproval(bundle, versionId, data));
  }

  async function handleUploadVersion(input: VersionUploadInput) {
    if (!bundle) return;
    runOwnerAction(
      () => demoUploadVersion(bundle, input),
      "Versi baru ditambahkan. Di demo, gambarnya hanya tersimpan sampai halaman dimuat ulang."
    );
  }

  async function handleSwitchVersionStatus(
    versionId: string,
    next: "in_review" | "changes_requested"
  ) {
    if (!bundle) return;
    runOwnerAction(() => demoSwitchVersionStatus(bundle, versionId, next));
  }

  async function handleRenameFrame(_versionId: string, frameId: string, title: string) {
    if (!bundle) return;
    runOwnerAction(() => demoRenameFrame(bundle, frameId, title));
  }

  async function handleReorderFrames(_versionId: string, orderedFrameIds: string[]) {
    if (!bundle) return;
    runOwnerAction(() => demoReorderFrames(bundle, orderedFrameIds));
  }

  async function handleChangePinScope(pinId: string, scopeStatus: PinScopeStatus) {
    if (!bundle) return;
    runOwnerAction(
      () => demoChangePinScope(bundle, pinId, scopeStatus),
      scopeStatus === "out_of_scope"
        ? "Pin ditandai Out of Scope."
        : "Pin dikembalikan ke dalam scope."
    );
  }

  async function handleProposeChangeOrder(input: ProposeChangeOrderInput) {
    if (!bundle) return;
    runOwnerAction(() => demoProposeChangeOrder(bundle, input));
  }

  async function handleRespondChangeOrder(
    changeOrderId: string,
    decision: "accepted" | "declined"
  ) {
    if (!bundle) return;
    runClientAction(
      () => demoRespondChangeOrder(bundle, changeOrderId, decision),
      "Gagal memproses biaya tambahan."
    );
  }

  async function handleTogglePinVote(pinId: string) {
    if (!bundle) return;
    runClientAction(() => demoTogglePinVote(bundle, pinId), "Gagal memberi vote pin.");
  }

  async function handleVoteConcept(versionId: string, frameId: string) {
    if (!bundle) return;
    runClientAction(
      () => demoVoteConcept(bundle, versionId, frameId),
      "Gagal memberi voting konsep."
    );
  }

  async function handleSelectConceptWinner(versionId: string, frameId: string) {
    if (!bundle) return;
    runOwnerAction(
      () => demoSelectConceptWinner(bundle, versionId, frameId),
      "Pemenang konsep ditetapkan."
    );
  }

  async function handleVerifyPinFix(
    pinId: string,
    decision: "confirmed" | "rejected",
    comment?: string
  ) {
    if (!bundle) return;
    runClientAction(
      () => demoVerifyPinFix(bundle, pinId, decision, comment),
      "Gagal memverifikasi perbaikan."
    );
  }

  function handleResetDemo() {
    const fresh = resetDemoBundle(role);
    setBundle(fresh);
    showToast({ message: "Demo direset ke kondisi awal.", tone: "info" });
  }

  const demoBanner = (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-950 px-3 py-2 text-xs text-slate-200 sm:px-4">
      <div className="flex flex-wrap items-center gap-2.5">
        <span className="inline-flex items-center gap-1 rounded border border-slate-600 px-2 py-0.5 text-[11px] font-bold text-slate-100">
          <Sparkles className="h-3 w-3" aria-hidden="true" />
          Demo interaktif
        </span>
        <span className="hidden text-slate-400 md:inline">
          Coba buka di 2 tab browser untuk melihat sinkronisasi lokal langsung.
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div
          role="group"
          aria-label="Pilih peran demo"
          className="inline-flex rounded border border-slate-700 bg-slate-900 p-0.5"
        >
          <button
            type="button"
            onClick={() => setRole("client")}
            aria-pressed={role === "client"}
            className={`min-h-[36px] rounded px-3 text-xs font-semibold transition ${
              role === "client" ? "bg-[#F3F3EF] text-[#141414]" : "text-slate-300 hover:text-white"
            }`}
          >
            Sebagai Klien
          </button>
          <button
            type="button"
            onClick={() => setRole("owner")}
            aria-pressed={role === "owner"}
            className={`min-h-[36px] rounded px-3 text-xs font-semibold transition ${
              role === "owner" ? "bg-[#F3F3EF] text-[#141414]" : "text-slate-300 hover:text-white"
            }`}
          >
            Sebagai Desainer
          </button>
        </div>

        <button
          type="button"
          onClick={handleResetDemo}
          className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:border-slate-500"
        >
          <RotateCcw className="h-3 w-3" />
          <span>Reset demo</span>
        </button>

        <Link
          href="/login?mode=signup"
          className="inline-flex items-center rounded bg-[#F3F3EF] px-2.5 py-1 text-[11px] font-bold text-[#141414] hover:bg-white"
        >
          Daftar untuk proyek asli
        </Link>
        <LocaleToggle locale={locale} onChange={setLocale} variant="dark" />
      </div>
    </div>
  );

  const isOwnerRole = role === "owner";
  const sortedDemoVersions = [...bundle.versions].sort(
    (a, b) => a.version_number - b.version_number
  );
  const latestDemoVersion = sortedDemoVersions[sortedDemoVersions.length - 1];

  return (
    <>
      <ReviewWorkspace
        bundle={{ ...bundle, project: { ...bundle.project, locale } }}
        mode="demo"
        presenceMembers={presenceMembers}
        connectionState="connected"
        onCreatePin={handleCreatePin}
        onSubmitDrafts={role === "client" ? handleSubmitDrafts : undefined}
        onChangePinStatus={handleChangePinStatus}
        onChangePinScope={isOwnerRole ? handleChangePinScope : undefined}
        onTogglePinVote={handleTogglePinVote}
        onVoteConcept={handleVoteConcept}
        onSelectConceptWinner={handleSelectConceptWinner}
        onVerifyPinFix={role === "client" ? handleVerifyPinFix : undefined}
        onProposeChangeOrder={isOwnerRole ? handleProposeChangeOrder : undefined}
        onRespondChangeOrder={role === "client" ? handleRespondChangeOrder : undefined}
        onDeletePin={handleDeletePin}
        onAddReply={handleAddReply}
        onEditComment={handleEditComment}
        onDeleteComment={handleDeleteComment}
        onApproveVersion={role === "client" ? handleApproveVersion : undefined}
        onRecordApproval={isOwnerRole ? handleRecordApproval : undefined}
        onOpenUploadModal={isOwnerRole ? () => setUploadOpen(true) : undefined}
        onOpenShareModal={isOwnerRole ? () => setShareOpen(true) : undefined}
        onSwitchVersionStatus={isOwnerRole ? handleSwitchVersionStatus : undefined}
        onRenameFrame={isOwnerRole ? handleRenameFrame : undefined}
        onReorderFrames={isOwnerRole ? handleReorderFrames : undefined}
        topSlot={demoBanner}
        initialFrameId={initialFrameId}
        initialPinId={initialPinId}
      />

      {isOwnerRole && (
        <>
          <VersionUploadModal
            open={uploadOpen}
            nextVersionNumber={(latestDemoVersion?.version_number ?? 0) + 1}
            initialNotes={buildReleaseNotesForNextUpload(bundle)}
            onSubmitUpload={handleUploadVersion}
            onClose={() => setUploadOpen(false)}
          />
          <SharePanel
            open={shareOpen}
            projectTitle={bundle.project.title}
            versionLabel={latestDemoVersion?.label ?? "v1"}
            shareToken={bundle.project.share_token}
            hasPasscode={false}
            reviewUrlOverride={
              typeof window !== "undefined" ? `${window.location.origin}/demo` : "/demo"
            }
            onUpdatePasscode={async () => {
              showToast({
                message: "Di demo, passcode tidak bisa diubah. Coba di proyek asli.",
                tone: "info",
              });
            }}
            onRotateToken={async () => {
              showToast({
                message: "Di demo, link tidak bisa diganti. Coba di proyek asli.",
                tone: "info",
              });
            }}
            onClose={() => setShareOpen(false)}
          />
        </>
      )}
    </>
  );
}

export default function DemoPage() {
  return (
    <Suspense fallback={<WorkspaceSkeleton label="Memuat demo interaktif SignOff" />}>
      <DemoWorkspaceInner />
    </Suspense>
  );
}
