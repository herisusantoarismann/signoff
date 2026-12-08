import { confirmNameMatches } from "@/lib/utils/names";
import { formatIdr } from "@/lib/future/contract-quota";
import { PolicyError } from "@/lib/future/policy-error";
import {
  approvalSourceLabel,
  type ActorRole,
  type ApprovalSource,
  type ChangeOrderRecord,
  type DesignVersionRecord,
  type PinRecord,
  type ProjectRecord,
} from "@/lib/domain/types";

export { PolicyError };

export interface RevisionPolicyContext {
  project: Pick<ProjectRecord, "archived_at"> & {
    contract_config?: ProjectRecord["contract_config"];
  };
  version: Pick<DesignVersionRecord, "status" | "label"> & {
    round_number?: number;
  };
  actorRole: ActorRole;
}

/**
 * Centralized guard for creating new pins or submitting draft feedback.
 * Enforces archived-project, approved-version locks, and Phase 2.1 revision round quotas.
 */
export function assertCanCreatePin(ctx: RevisionPolicyContext): void {
  assertCanMutateReview(ctx);

  const includedRounds = ctx.project.contract_config?.includedRevisionRounds;
  if (
    ctx.actorRole === "client" &&
    typeof includedRounds === "number" &&
    Number.isFinite(includedRounds) &&
    includedRounds >= 0
  ) {
    const roundNumber = Math.max(0, ctx.version.round_number ?? 0);
    if (roundNumber >= includedRounds) {
      const extraPrice = ctx.project.contract_config?.extraRoundPriceIdr;
      const extraHint =
        typeof extraPrice === "number" && extraPrice > 0
          ? ` Putaran tambahan dikenakan biaya ${formatIdr(extraPrice)}/ronde.`
          : "";
      throw new PolicyError(
        "REVISION_QUOTA_EXCEEDED",
        `Kuota revisi kontrak (${includedRounds} putaran) sudah habis (0 / ${includedRounds}). Hubungi desainer untuk tambahan revisi atau klik Approve jika desain sudah sesuai.${extraHint}`,
        409
      );
    }
  }
}

/**
 * Guard for replying, resolving, reopening, editing, or deleting existing pins/comments.
 * Keeps existing thread discussion alive even when included revision quota reaches 0.
 */
export function assertCanMutateReview(ctx: RevisionPolicyContext): void {
  if (ctx.project.archived_at) {
    throw new PolicyError("PROJECT_ARCHIVED", "Proyek ini sudah diarsip, review ditutup.", 409);
  }
  if (ctx.version.status === "approved") {
    throw new PolicyError(
      "VERSION_APPROVED_LOCKED",
      `Versi ${ctx.version.label} sudah di-ACC. Unggah versi baru untuk perubahan lanjutan.`,
      409
    );
  }
}

export interface ApproveVersionContext {
  project: Pick<ProjectRecord, "archived_at"> & {
    final_approver_name?: string | null;
  };
  latestVersion: Pick<DesignVersionRecord, "id" | "version_number">;
  targetVersion: Pick<DesignVersionRecord, "id" | "version_number" | "status" | "label">;
  actorRole: ActorRole;
  actorName: string;
  confirmName: string;
  agreed: boolean;
}

export function assertCanApproveVersion(ctx: ApproveVersionContext): void {
  if (ctx.actorRole !== "client") {
    throw new PolicyError(
      "OWNER_USE_RECORD_APPROVAL",
      "Desainer menggunakan fitur Catat ACC untuk persetujuan eksternal.",
      403
    );
  }
  if (ctx.project.archived_at) {
    throw new PolicyError("PROJECT_ARCHIVED", "Proyek ini sudah diarsip.", 409);
  }
  const designated = ctx.project.final_approver_name?.trim();
  if (designated && !confirmNameMatches(ctx.actorName, designated)) {
    throw new PolicyError(
      "DESIGNATED_APPROVER_ONLY",
      `Persetujuan final hanya dapat dilakukan oleh PIC yang ditunjuk (${designated}).`,
      403
    );
  }
  if (ctx.targetVersion.id !== ctx.latestVersion.id) {
    throw new PolicyError("NOT_LATEST_VERSION", "Hanya versi terbaru yang dapat disetujui.", 409);
  }
  if (ctx.targetVersion.status !== "in_review") {
    throw new PolicyError(
      "VERSION_NOT_IN_REVIEW",
      `Versi ${ctx.targetVersion.label} tidak berstatus menunggu review.`,
      409
    );
  }
  if (!ctx.agreed) {
    throw new PolicyError(
      "AGREEMENT_REQUIRED",
      "Centang pernyataan persetujuan final terlebih dahulu.",
      400
    );
  }
  if (!confirmNameMatches(ctx.confirmName, ctx.actorName)) {
    throw new PolicyError(
      "CONFIRM_NAME_MISMATCH",
      `Nama konfirmasi harus sesuai dengan "${ctx.actorName}".`,
      400
    );
  }
}

export interface RecordApprovalContext {
  project: Pick<ProjectRecord, "archived_at">;
  latestVersion: Pick<DesignVersionRecord, "id">;
  targetVersion: Pick<DesignVersionRecord, "id" | "status" | "label">;
  actorRole: ActorRole;
  clientName: string;
  source: ApprovalSource;
}

export function assertCanRecordApproval(ctx: RecordApprovalContext): void {
  if (ctx.actorRole !== "owner") {
    throw new PolicyError("FORBIDDEN", "Hanya pemilik proyek yang dapat mencatat ACC.", 403);
  }
  if (ctx.project.archived_at) {
    throw new PolicyError("PROJECT_ARCHIVED", "Proyek ini sudah diarsip.", 409);
  }
  if (ctx.targetVersion.id !== ctx.latestVersion.id) {
    throw new PolicyError(
      "NOT_LATEST_VERSION",
      "Hanya versi terbaru yang dapat dicatat ACC-nya.",
      409
    );
  }
  if (ctx.targetVersion.status !== "in_review") {
    throw new PolicyError(
      "VERSION_NOT_IN_REVIEW",
      `Versi ${ctx.targetVersion.label} sudah tidak berstatus in_review.`,
      409
    );
  }
  if (!ctx.clientName.trim()) {
    throw new PolicyError("INVALID_CLIENT_NAME", "Nama klien wajib diisi.", 400);
  }
}

export function buildApprovalStatement(params: {
  versionLabel: string;
  actorName: string;
  locale?: "id" | "en";
}): string {
  if (params.locale === "en") {
    return `I (${params.actorName.trim()}) approve design ${params.versionLabel} as the final version.`;
  }
  return `Saya (${params.actorName.trim()}) menyetujui desain ${params.versionLabel} sebagai versi final.`;
}

export function buildOwnerRecordedStatement(params: {
  ownerName: string;
  clientName: string;
  source: ApprovalSource;
}): string {
  return `Dicatat oleh ${params.ownerName.trim()} berdasarkan ACC dari ${params.clientName.trim()} via ${approvalSourceLabel(params.source)}.`;
}

export function assertCanSetPinScope(
  ctx: RevisionPolicyContext & { pin: Pick<PinRecord, "submitted_at"> }
): void {
  assertCanMutateReview(ctx);
  if (ctx.actorRole !== "owner") {
    throw new PolicyError(
      "FORBIDDEN_PIN_SCOPE",
      "Hanya pemilik proyek yang dapat menandai status scope pin.",
      403
    );
  }
  if (ctx.pin.submitted_at === null) {
    throw new PolicyError(
      "PIN_IS_DRAFT",
      "Pin draft belum dikirim klien sehingga belum bisa ditandai Out of Scope.",
      409
    );
  }
}

export function assertCanProposeChangeOrder(ctx: {
  project: Pick<ProjectRecord, "archived_at">;
  actorRole: ActorRole;
}): void {
  if (ctx.project.archived_at) {
    throw new PolicyError(
      "PROJECT_ARCHIVED",
      "Proyek ini sudah diarsip, tidak dapat mengajukan biaya tambahan.",
      409
    );
  }
  if (ctx.actorRole !== "owner") {
    throw new PolicyError(
      "FORBIDDEN_CHANGE_ORDER",
      "Hanya pemilik proyek yang dapat mengajukan biaya tambahan.",
      403
    );
  }
}

export function assertCanRespondChangeOrder(ctx: {
  project: Pick<ProjectRecord, "archived_at">;
  order: Pick<ChangeOrderRecord, "status">;
  actorRole: ActorRole;
}): void {
  if (ctx.project.archived_at) {
    throw new PolicyError(
      "PROJECT_ARCHIVED",
      "Proyek ini sudah diarsip, keputusan biaya tambahan ditutup.",
      409
    );
  }
  if (ctx.actorRole !== "client") {
    throw new PolicyError(
      "CLIENT_ONLY_CHANGE_ORDER_DECISION",
      "Hanya klien yang dapat menyetujui atau menolak pengajuan biaya tambahan.",
      403
    );
  }
  if (ctx.order.status !== "proposed") {
    throw new PolicyError(
      "CHANGE_ORDER_ALREADY_DECIDED",
      "Pengajuan biaya tambahan ini sudah diputuskan sebelumnya.",
      409
    );
  }
}

export function assertCanTogglePinVote(ctx: {
  project: Pick<ProjectRecord, "archived_at">;
  version: Pick<DesignVersionRecord, "status" | "label">;
  pin: Pick<PinRecord, "submitted_at">;
}): void {
  if (ctx.project.archived_at) {
    throw new PolicyError("PROJECT_ARCHIVED", "Proyek ini sudah diarsip, review ditutup.", 409);
  }
  if (ctx.version.status === "approved") {
    throw new PolicyError(
      "VERSION_APPROVED_LOCKED",
      `Versi ${ctx.version.label} sudah di-ACC.`,
      409
    );
  }
  if (ctx.pin.submitted_at === null) {
    throw new PolicyError("PIN_IS_DRAFT", "Draft pin belum dapat diberi vote.", 409);
  }
}

export function assertCanVerifyPinFix(ctx: {
  project: Pick<ProjectRecord, "archived_at">;
  pin: Pick<PinRecord, "submitted_at" | "status">;
  actorRole: ActorRole;
}): void {
  if (ctx.project.archived_at) {
    throw new PolicyError("PROJECT_ARCHIVED", "Proyek ini sudah diarsip, review ditutup.", 409);
  }
  if (ctx.actorRole !== "client") {
    throw new PolicyError(
      "CLIENT_ONLY_FIX_CONFIRMATION",
      "Hanya klien yang dapat mengonfirmasi hasil perbaikan pin.",
      403
    );
  }
  if (ctx.pin.submitted_at === null || ctx.pin.status !== "resolved") {
    throw new PolicyError(
      "PIN_NOT_RESOLVED",
      "Hanya pin berstatus selesai yang dapat dikonfirmasi perbaikannya.",
      409
    );
  }
}

export function assertCanVoteConcept(ctx: {
  project: Pick<ProjectRecord, "archived_at">;
  version: Pick<DesignVersionRecord, "status" | "label" | "version_mode">;
}): void {
  if (ctx.project.archived_at) {
    throw new PolicyError("PROJECT_ARCHIVED", "Proyek ini sudah diarsip, voting ditutup.", 409);
  }
  if (ctx.version.status === "approved") {
    throw new PolicyError(
      "VERSION_APPROVED_LOCKED",
      `Versi ${ctx.version.label} sudah di-ACC.`,
      409
    );
  }
  if (ctx.version.version_mode !== "concept_vote") {
    throw new PolicyError(
      "NOT_CONCEPT_VOTE_VERSION",
      `Versi ${ctx.version.label} bukan versi voting konsep A/B.`,
      409
    );
  }
}
