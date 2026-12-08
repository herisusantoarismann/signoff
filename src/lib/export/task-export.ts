import { formatTimecode } from "@/lib/canvas/timecode";
import {
  PIN_CATEGORY_LABELS,
  PIN_STATUS_LABELS,
  type DesignFrameRecord,
  type PinRecord,
} from "@/lib/domain/types";

export interface TaskExportItem {
  pinId: string;
  pinNumber: number;
  frameId: string;
  frameTitle: string;
  frameImageUrl: string;
  categoryLabel: string;
  statusLabel: string;
  scopeLabel: string;
  xNorm: number;
  yNorm: number;
  wNorm: number | null;
  hNorm: number | null;
  timestampMs: number | null;
  timecodeLabel: string | null;
  firstComment: string;
  authorName: string;
  deepLinkUrl: string;
  sourceUrl: string | null;
  consoleErrors: string[];
}

export interface BuildTaskExportParams {
  reviewPath: string;
  appOrigin?: string;
  frames: DesignFrameRecord[];
  pins: PinRecord[];
}

export function buildTaskExportItems({
  reviewPath,
  appOrigin = "",
  frames,
  pins,
}: BuildTaskExportParams): TaskExportItem[] {
  const frameMap = new Map(frames.map((f) => [f.id, f]));
  const baseUrl = `${appOrigin.replace(/\/+$/, "")}${reviewPath}`;
  const sep = baseUrl.includes("?") ? "&" : "?";

  return pins
    .filter((p) => p.submitted_at !== null)
    .sort((a, b) => a.pin_number - b.pin_number)
    .map((pin) => {
      const frame = frameMap.get(pin.frame_id);
      const activeComments = pin.comments.filter((c) => !c.deleted_at);
      const firstComment = activeComments[0]?.body ?? "(Tanpa komentar)";
      const meta = (frame?.frame_meta ?? null) as Record<string, unknown> | null;
      const clientMeta = pin.client_meta as (PinRecord["client_meta"] & { url?: string }) | null;
      const sourceUrl =
        clientMeta?.url || (typeof meta?.sourceUrl === "string" ? meta.sourceUrl : null);
      const consoleErrors = Array.isArray(meta?.consoleErrors)
        ? meta.consoleErrors.filter((e): e is string => typeof e === "string")
        : [];
      const timecodeLabel =
        pin.timestamp_ms !== null && pin.timestamp_ms !== undefined
          ? formatTimecode(pin.timestamp_ms)
          : null;

      return {
        pinId: pin.id,
        pinNumber: pin.pin_number,
        frameId: pin.frame_id,
        frameTitle: frame?.title ?? "Frame",
        frameImageUrl: frame?.signed_url ?? "",
        categoryLabel: PIN_CATEGORY_LABELS[pin.category] ?? pin.category,
        statusLabel: PIN_STATUS_LABELS[pin.status] ?? pin.status,
        scopeLabel: pin.scope_status === "out_of_scope" ? "Out of Scope" : "In Scope",
        xNorm: pin.x_norm,
        yNorm: pin.y_norm,
        wNorm: pin.w_norm,
        hNorm: pin.h_norm,
        timestampMs: pin.timestamp_ms ?? null,
        timecodeLabel,
        firstComment,
        authorName: pin.author_name,
        deepLinkUrl: `${baseUrl}${sep}frame=${encodeURIComponent(pin.frame_id)}&pin=${encodeURIComponent(pin.id)}`,
        sourceUrl,
        consoleErrors,
      };
    });
}

/** Escapes RFC 4180 CSV cells and defuses spreadsheet formula injection (`=`, `+`, `-`, `@`). */
export function escapeCsvCell(value: unknown): string {
  let text = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export function buildTasksCsv(items: TaskExportItem[]): string {
  const header = [
    "Pin",
    "Frame",
    "Category",
    "Status",
    "Scope",
    "Timecode",
    "Author",
    "Feedback",
    "Deep Link",
    "Source URL",
    "Console Errors",
  ].join(",");

  const rows = items.map((item) =>
    [
      `#${item.pinNumber}`,
      item.frameTitle,
      item.categoryLabel,
      item.statusLabel,
      item.scopeLabel,
      item.timecodeLabel ?? "",
      item.authorName,
      item.firstComment,
      item.deepLinkUrl,
      item.sourceUrl ?? "",
      item.consoleErrors.join(" | "),
    ]
      .map(escapeCsvCell)
      .join(",")
  );

  return [header, ...rows].join("\r\n");
}

export function buildTasksMarkdown(
  projectTitle: string,
  versionLabel: string,
  items: TaskExportItem[]
): string {
  const lines = [`# Task Feedback — ${projectTitle} (${versionLabel})`, ""];
  if (items.length === 0) {
    lines.push("_Belum ada pin feedback yang dikirim._");
    return lines.join("\n");
  }

  for (const item of items) {
    const done = item.statusLabel === PIN_STATUS_LABELS.resolved ? "x" : " ";
    const timePart = item.timecodeLabel ? ` · @ ${item.timecodeLabel}` : "";
    lines.push(
      `- [${done}] **#${item.pinNumber} · ${item.categoryLabel} · ${item.frameTitle}**${timePart} (${item.scopeLabel})`
    );
    lines.push(`  - Feedback (${item.authorName}): ${item.firstComment}`);
    lines.push(`  - Deep link: ${item.deepLinkUrl}`);
    if (item.sourceUrl) {
      lines.push(`  - URL: ${item.sourceUrl}`);
    }
    if (item.consoleErrors.length > 0) {
      lines.push(`  - Console errors: ${item.consoleErrors.slice(0, 3).join("; ")}`);
    }
  }
  return lines.join("\n");
}

/**
 * Generates a padded PNG crop around a pin coordinate or region rectangle on the client.
 * Returns null safely when canvas / CORS image decoding is unavailable.
 */
export async function cropPinAreaPng(
  imageSrc: string,
  pin: Pick<PinRecord, "x_norm" | "y_norm" | "w_norm" | "h_norm" | "kind" | "pin_number">
): Promise<Blob | null> {
  if (!imageSrc || typeof document === "undefined" || typeof Image === "undefined") {
    return null;
  }

  const img = await new Promise<HTMLImageElement | null>((resolve) => {
    const el = new Image();
    el.crossOrigin = "anonymous";
    el.onload = () => resolve(el);
    el.onerror = () => resolve(null);
    el.src = imageSrc;
  });
  if (!img || !img.naturalWidth || !img.naturalHeight) {
    return null;
  }

  const natW = img.naturalWidth;
  const natH = img.naturalHeight;
  const targetX = pin.x_norm * natW;
  const targetY = pin.y_norm * natH;
  const regionW = pin.kind === "box" && pin.w_norm ? pin.w_norm * natW : Math.min(280, natW * 0.35);
  const regionH = pin.kind === "box" && pin.h_norm ? pin.h_norm * natH : Math.min(220, natH * 0.35);

  const pad = 48;
  const cropX = Math.max(
    0,
    Math.round((pin.kind === "box" ? targetX : targetX - regionW / 2) - pad)
  );
  const cropY = Math.max(
    0,
    Math.round((pin.kind === "box" ? targetY : targetY - regionH / 2) - pad)
  );
  const cropW = Math.min(natW - cropX, Math.max(120, Math.round(regionW + pad * 2)));
  const cropH = Math.min(natH - cropY, Math.max(100, Math.round(regionH + pad * 2)));

  const canvas = document.createElement("canvas");
  canvas.width = cropW;
  canvas.height = cropH;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  try {
    ctx.drawImage(img, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);
    ctx.strokeStyle = "#F43F5E";
    ctx.lineWidth = 3;
    if (pin.kind === "box" && pin.w_norm && pin.h_norm) {
      ctx.strokeRect(targetX - cropX, targetY - cropY, pin.w_norm * natW, pin.h_norm * natH);
    } else {
      ctx.beginPath();
      ctx.arc(targetX - cropX, targetY - cropY, 14, 0, Math.PI * 2);
      ctx.stroke();
    }

    return await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  } catch {
    return null;
  }
}
