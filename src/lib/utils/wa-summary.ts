import { PIN_CATEGORY_LABELS, type DesignFrameRecord, type PinRecord } from "@/lib/domain/types";

/** Which pins a WhatsApp summary covers. "unfinished" = Open + In Progress. */
export type WaSummaryFilter = "unfinished" | "open" | "in_progress" | "resolved";

const WA_STATUS_TAG: Record<PinRecord["status"], string> = {
  open: "Open",
  in_progress: "Dikerjakan",
  resolved: "Selesai",
};

const WA_HEADINGS: Record<WaSummaryFilter, string> = {
  unfinished: "Revisi Belum Selesai",
  open: "Ringkasan Revisi Open",
  in_progress: "Revisi Sedang Dikerjakan",
  resolved: "Daftar Revisi Selesai",
};

export function formatWhatsAppSummary(params: {
  projectTitle: string;
  versionLabel: string;
  pins: PinRecord[];
  frames: DesignFrameRecord[];
  statusFilter: WaSummaryFilter;
}): string {
  const frameMap = new Map(params.frames.map((f) => [f.id, f.title]));
  const matches = (p: PinRecord) =>
    params.statusFilter === "unfinished"
      ? p.status === "open" || p.status === "in_progress"
      : p.status === params.statusFilter;
  const eligible = params.pins
    .filter((p) => p.submitted_at !== null && matches(p))
    .sort((a, b) => a.pin_number - b.pin_number);

  if (eligible.length === 0) return "";

  const heading = `*${WA_HEADINGS[params.statusFilter]} — ${params.projectTitle} (${params.versionLabel})*`;
  const showStatus = params.statusFilter === "unfinished";

  const lines = eligible.map((pin) => {
    const frameTitle = frameMap.get(pin.frame_id) ?? "Frame";
    const categoryLabel = PIN_CATEGORY_LABELS[pin.category] ?? "Umum";
    const firstComment = pin.comments.find((c) => !c.deleted_at)?.body ?? "(Komentar dihapus)";
    const status = showStatus ? ` · ${WA_STATUS_TAG[pin.status]}` : "";
    return `- #${pin.pin_number} [${categoryLabel}${status}] (${frameTitle}): ${firstComment}`;
  });

  return `${heading}\n\n${lines.join("\n")}`;
}

export function buildWhatsAppTextUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export function buildWhatsAppShareUrl(params: {
  reviewUrl: string;
  projectTitle: string;
  versionLabel: string;
  passcode?: string | null;
}): string {
  const parts = [
    `Halo, silakan review desain *${params.projectTitle}* (${params.versionLabel}) di *SignOff* lewat link berikut:`,
    params.reviewUrl,
  ];
  if (params.passcode) {
    parts.push(`Passcode: ${params.passcode}`);
  }
  parts.push("Klik langsung di atas gambar untuk menaruh pin revisi tanpa perlu login.");
  return buildWhatsAppTextUrl(parts.join("\n\n"));
}
