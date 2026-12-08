"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { Copy, Crop, Download, ExternalLink, ListTodo, Send, X } from "lucide-react";
import { useFocusTrap } from "@/lib/a11y/use-focus-trap";
import {
  buildTaskExportItems,
  buildTasksCsv,
  buildTasksMarkdown,
  cropPinAreaPng,
} from "@/lib/export/task-export";
import type { DesignFrameRecord, PinRecord, TaskIntegrationProvider } from "@/lib/domain/types";

interface ExportTasksModalProps {
  open: boolean;
  projectId: string;
  projectTitle: string;
  shareToken: string;
  versionId: string;
  versionLabel: string;
  mode: "owner" | "client" | "demo";
  frames: DesignFrameRecord[];
  pins: PinRecord[];
  selectedPin: PinRecord | null;
  onClose: () => void;
  onNotified?: (message: string, tone: "success" | "info" | "error") => void;
}

function triggerBlobDownload(blob: Blob, filename: string) {
  if (typeof URL.createObjectURL !== "function") return;
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL?.(url), 1000);
}

export function ExportTasksModal({
  open,
  projectId,
  projectTitle,
  shareToken,
  versionId,
  versionLabel,
  mode,
  frames,
  pins,
  selectedPin,
  onClose,
  onNotified,
}: ExportTasksModalProps) {
  const modalRef = useFocusTrap<HTMLDivElement>(open, onClose);

  const [busyProvider, setBusyProvider] = useState<TaskIntegrationProvider | null>(null);
  const [pushResults, setPushResults] = useState<
    { pinNumber: number; externalId: string; url: string }[]
  >([]);
  const [pushError, setPushError] = useState<string | null>(null);

  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const exportItems = useMemo(
    () =>
      buildTaskExportItems({
        reviewPath: `/r/${shareToken}`,
        appOrigin: origin,
        frames,
        pins,
      }),
    [shareToken, origin, frames, pins]
  );

  const markdownPreview = useMemo(
    () => buildTasksMarkdown(projectTitle, versionLabel, exportItems),
    [projectTitle, versionLabel, exportItems]
  );

  if (!open) return null;

  const selectedFrame = selectedPin
    ? (frames.find((f) => f.id === selectedPin.frame_id) ?? null)
    : null;
  const canCropSelectedPin = Boolean(
    selectedPin && selectedFrame && selectedFrame.media_type !== "video" && selectedFrame.signed_url
  );

  function handleDownloadCsv() {
    const csv = buildTasksCsv(exportItems);
    triggerBlobDownload(
      new Blob([csv], { type: "text/csv;charset=utf-8" }),
      `${projectTitle.toLowerCase().replace(/[^a-z0-9]+/gi, "-")}-${versionLabel}-tasks.csv`
    );
    onNotified?.("File CSV tugas berhasil diunduh.", "success");
  }

  function handleDownloadMd() {
    triggerBlobDownload(
      new Blob([markdownPreview], { type: "text/markdown;charset=utf-8" }),
      `${projectTitle.toLowerCase().replace(/[^a-z0-9]+/gi, "-")}-${versionLabel}-tasks.md`
    );
    onNotified?.("File Markdown tugas berhasil diunduh.", "success");
  }

  async function handleCopyMarkdown() {
    try {
      await navigator.clipboard.writeText(markdownPreview);
      onNotified?.("Checklist Markdown disalin ke clipboard.", "success");
    } catch {
      onNotified?.("Gagal menyalin ke clipboard.", "error");
    }
  }

  async function handleCropPinPng() {
    if (!selectedPin || !selectedFrame?.signed_url) return;
    const blob = await cropPinAreaPng(selectedFrame.signed_url, selectedPin);
    if (!blob) {
      onNotified?.(
        "Crop PNG area pin belum bisa dibuat untuk frame ini (pastikan gambar sudah termuat).",
        "info"
      );
      return;
    }
    triggerBlobDownload(blob, `signoff-pin-${selectedPin.pin_number}.png`);
    onNotified?.(`Crop area Pin #${selectedPin.pin_number} diunduh.`, "success");
  }

  async function handlePushProvider(provider: TaskIntegrationProvider) {
    setBusyProvider(provider);
    setPushError(null);
    setPushResults([]);
    try {
      const res = await fetch(`/api/projects/${projectId}/export-tasks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider,
          versionId,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPushError(data.error || `Export ke ${provider} gagal.`);
        return;
      }
      setPushResults(data.created ?? []);
      onNotified?.(
        `${data.exportedCount ?? 0} pin berhasil dikirim ke ${provider.toUpperCase()}.`,
        "success"
      );
    } finally {
      setBusyProvider(null);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="export-tasks-title"
        ref={modalRef}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-lg border border-[#C9C9C0] bg-white p-5 text-[#141414] shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="export-tasks-title" className="flex items-center gap-2 text-base font-bold">
              <ListTodo className="h-4 w-4" aria-hidden="true" />
              Export Tugas Developer ({versionLabel})
            </h2>
            <p className="mt-0.5 text-xs text-[#52524E]">
              {exportItems.length} pin feedback siap diexport lengkap dengan deep link frame.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal export"
            className="rounded p-1 text-[#787872] hover:bg-[#F3F3EF] hover:text-[#141414]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={exportItems.length === 0}
            onClick={handleDownloadCsv}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded bg-[#141414] px-3 text-xs font-semibold text-[#F3F3EF] hover:bg-neutral-800 disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            Download CSV
          </button>
          <button
            type="button"
            disabled={exportItems.length === 0}
            onClick={handleDownloadMd}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded border border-[#C9C9C0] bg-white px-3 text-xs font-semibold hover:border-[#141414] disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            Download Markdown
          </button>
          <button
            type="button"
            disabled={exportItems.length === 0}
            onClick={handleCopyMarkdown}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded border border-[#C9C9C0] bg-white px-3 text-xs font-semibold hover:border-[#141414] disabled:opacity-40"
          >
            <Copy className="h-3.5 w-3.5" />
            Salin Checklist
          </button>
          {canCropSelectedPin && selectedPin && (
            <button
              type="button"
              onClick={handleCropPinPng}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded border border-[#C9C9C0] bg-white px-3 text-xs font-semibold hover:border-[#141414]"
            >
              <Crop className="h-3.5 w-3.5" />
              Crop Area Pin #{selectedPin.pin_number} (PNG)
            </button>
          )}
        </div>

        <pre className="mt-3 max-h-44 overflow-auto rounded border border-[#DFDFD8] bg-[#FAFAF8] p-3 font-mono text-[11px] whitespace-pre-wrap text-[#141414]">
          {markdownPreview}
        </pre>

        {mode === "owner" && (
          <div className="mt-4 border-t border-[#DFDFD8] pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[#141414]">
                Kirim langsung ke Issue / Card:
              </p>
              <Link
                href="/settings"
                className="text-[11px] font-semibold text-[#52524E] underline hover:text-[#141414]"
              >
                Atur Token di Pengaturan
              </Link>
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              {(["github", "linear", "trello"] as TaskIntegrationProvider[]).map((prov) => (
                <button
                  key={prov}
                  type="button"
                  disabled={exportItems.length === 0 || busyProvider !== null}
                  onClick={() => handlePushProvider(prov)}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded border border-[#C9C9C0] bg-white px-3 text-xs font-semibold hover:border-[#141414] disabled:opacity-40"
                >
                  <Send className="h-3.5 w-3.5" />
                  {busyProvider === prov ? "Mengirim..." : `Push ke ${prov.toUpperCase()}`}
                </button>
              ))}
            </div>
            {pushError && <p className="mt-2 text-xs font-medium text-rose-700">{pushError}</p>}
            {pushResults.length > 0 && (
              <ul className="mt-2 space-y-1 text-xs">
                {pushResults.map((r) => (
                  <li key={`${r.pinNumber}-${r.externalId}`} className="flex items-center gap-1.5">
                    <span className="font-mono-data font-semibold">Pin #{r.pinNumber}</span>
                    {r.url ? (
                      <a
                        href={r.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-emerald-700 underline"
                      >
                        {r.externalId}
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : (
                      <span className="text-emerald-700">{r.externalId}</span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
