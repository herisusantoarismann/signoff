import {
  PIN_STATUS_LABELS,
  approvalSourceLabel,
  type PinStatus,
  type ProjectActivityRecord,
} from "@/lib/domain/types";
import { formatIdr } from "@/lib/future/contract-quota";

/**
 * Human sentence for a timeline entry (without the actor name), e.g. "menandai Pin #3 selesai".
 * Unknown types fall back to a readable form of the code instead of the raw snake_case.
 */
export function describeActivity(
  act: Pick<ProjectActivityRecord, "action_type" | "metadata">
): string {
  const m = (act.metadata ?? {}) as Record<string, unknown>;
  const pin = typeof m.pinNumber === "number" ? ` Pin #${m.pinNumber}` : " pin";
  const version = typeof m.versionLabel === "string" ? ` ${m.versionLabel}` : "";

  switch (act.action_type) {
    case "version_uploaded": {
      const frames = typeof m.frameCount === "number" ? ` (${m.frameCount} frame)` : "";
      return `mengunggah versi${version}${frames}`;
    }
    case "extension_captured": {
      const frames = typeof m.frameCount === "number" ? ` (${m.frameCount} frame)` : "";
      return `mengirim capture browser${version}${frames}`;
    }
    case "concept_voted": {
      const title = typeof m.frameTitle === "string" && m.frameTitle ? `: ${m.frameTitle}` : "";
      return `memilih konsep${title}`;
    }
    case "concept_winner_selected": {
      const title = typeof m.frameTitle === "string" && m.frameTitle ? `: ${m.frameTitle}` : "";
      return `menetapkan pemenang konsep${title}`;
    }
    case "tasks_exported": {
      const provider = typeof m.provider === "string" ? m.provider : "task tracker";
      const count = typeof m.count === "number" ? ` (${m.count} pin)` : "";
      return `mengekspor task ke ${provider}${count}`;
    }
    case "pin_created":
      return `menambahkan${pin}`;
    case "feedback_submitted": {
      const count = typeof m.count === "number" ? `${m.count} ` : "";
      return `mengirim ${count}feedback`;
    }
    case "pin_status_changed": {
      const label = PIN_STATUS_LABELS[m.status as PinStatus];
      return label ? `mengubah status${pin} jadi ${label}` : `mengubah status${pin}`;
    }
    case "pin_scope_changed":
      return m.scopeStatus === "out_of_scope"
        ? `menandai${pin} sebagai Out of Scope`
        : `mengembalikan${pin} ke dalam scope`;
    case "pin_resolved":
      return `menandai${pin} selesai`;
    case "fix_confirmed":
      return `mengonfirmasi perbaikan${pin} sudah OK`;
    case "fix_rejected":
      return `membuka kembali${pin} (perbaikan belum sesuai)`;
    case "pin_deleted":
      return `menghapus${pin}`;
    case "comment_added":
      return `membalas di${pin}`;
    case "comment_deleted":
      return "menghapus komentar";
    case "changes_requested":
      return `meminta revisi${version}`;
    case "version_approved":
      if (m.approvalMethod === "owner_recorded") {
        const via = typeof m.source === "string" ? ` via ${approvalSourceLabel(m.source)}` : "";
        return `mencatat ACC${version}${via}`;
      }
      return `menyetujui (ACC)${version}`;
    case "change_order_proposed": {
      const amount = typeof m.amountIdr === "number" ? ` (${formatIdr(m.amountIdr)})` : "";
      const title = typeof m.title === "string" && m.title ? `: ${m.title}` : "";
      return `mengajukan biaya tambahan${title}${amount}`;
    }
    case "change_order_accepted": {
      const amount = typeof m.amountIdr === "number" ? ` (${formatIdr(m.amountIdr)})` : "";
      const title = typeof m.title === "string" && m.title ? `: ${m.title}` : "";
      return `menyetujui biaya tambahan${title}${amount}`;
    }
    case "change_order_declined": {
      const title = typeof m.title === "string" && m.title ? `: ${m.title}` : "";
      return `menolak biaya tambahan${title}`;
    }
    case "team_member_added": {
      const email = typeof m.email === "string" ? m.email : "anggota";
      const role = typeof m.role === "string" ? ` (${m.role})` : "";
      return `mengundang anggota tim ${email}${role}`;
    }
    case "team_member_removed": {
      const email = typeof m.email === "string" ? m.email : "anggota";
      return `mencabut akses tim ${email}`;
    }
    case "invoice_created": {
      const amount = typeof m.amountIdr === "number" ? ` (${formatIdr(m.amountIdr)})` : "";
      return `membuat tagihan pembayaran${amount}`;
    }
    case "payment_link_generated": {
      const provider = typeof m.provider === "string" ? ` via ${m.provider}` : "";
      return `membuat link pembayaran${provider}`;
    }
    case "payment_proof_submitted": {
      const method = typeof m.method === "string" ? ` (${m.method})` : "";
      return `mengunggah bukti pembayaran${method}`;
    }
    case "payment_confirmed": {
      const amount = typeof m.amountIdr === "number" ? ` (${formatIdr(m.amountIdr)})` : "";
      return `mengonfirmasi pembayaran lunas${amount}`;
    }
    case "payment_rejected":
      return "meminta unggah ulang bukti pembayaran";
    case "share_token_rotated":
      return "membuat link review baru";
    case "project_archived":
      return "mengarsipkan proyek";
    case "project_unarchived":
      return "mengembalikan proyek dari arsip";
    default:
      return String(act.action_type).replaceAll("_", " ");
  }
}
