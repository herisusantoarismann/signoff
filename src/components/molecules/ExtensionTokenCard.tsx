"use client";

import React, { useEffect, useState } from "react";
import { Chrome, Copy, KeyRound, Plus, Trash2 } from "lucide-react";
import { useToast } from "@/components/providers/ToastProvider";

interface TokenItem {
  id: string;
  label: string;
  last_used_at: string | null;
  created_at: string;
}

export function ExtensionTokenCard() {
  const { showToast } = useToast();
  const [expanded, setExpanded] = useState(false);
  const [tokens, setTokens] = useState<TokenItem[]>([]);
  const [label, setLabel] = useState("Chrome Extension");
  const [createdPlaintext, setCreatedPlaintext] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!expanded) return;
    fetch("/api/extension/tokens")
      .then(async (res) => {
        if (res.ok) {
          const d = await res.json();
          if (Array.isArray(d.tokens)) setTokens(d.tokens);
        }
      })
      .catch(() => undefined);
  }, [expanded]);

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch("/api/extension/tokens", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label: label.trim() || "Chrome Extension" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast({ message: data.error || "Gagal membuat token ekstensi.", tone: "error" });
        return;
      }
      if (data.token) setTokens((prev) => [data.token as TokenItem, ...prev]);
      if (data.plaintextToken) setCreatedPlaintext(String(data.plaintextToken));
      showToast({ message: "Token Chrome Extension dibuat.", tone: "success" });
    } catch {
      showToast({ message: "Koneksi gagal. Coba lagi.", tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  async function handleRevoke(id: string) {
    setBusy(true);
    try {
      const res = await fetch(`/api/extension/tokens?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setTokens((prev) => prev.filter((t) => t.id !== id));
        showToast({ message: "Token dicabut.", tone: "info" });
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-lg border border-[#DFDFD8] bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-base font-bold">
          <Chrome className="h-4 w-4" aria-hidden="true" />
          SignOff Chrome Extension (Capture &amp; Telemetry)
        </h2>
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="min-h-[34px] rounded border border-[#C9C9C0] px-3 text-xs font-semibold text-[#141414] hover:bg-[#FAFAF8]"
        >
          {expanded ? "Tutup" : "Kelola Token Ekstensi"}
        </button>
      </div>
      <p className="mt-1 text-xs text-[#52524E]">
        Buat token akses untuk mengirim screenshot halaman web (Desktop 1440px / Mobile 390px) +
        console errors langsung dari browser ke proyek SignOff.
      </p>

      {expanded && (
        <>
          <form onSubmit={handleGenerate} className="mt-3 flex flex-col gap-2 sm:flex-row">
            <input
              value={label}
              maxLength={60}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Label perangkat (cth. MacBook Chrome)"
              className="min-h-[40px] flex-1 rounded border border-[#C9C9C0] px-3 text-sm"
            />
            <button
              type="submit"
              disabled={busy}
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded bg-[#141414] px-4 text-xs font-semibold text-[#F3F3EF] hover:bg-neutral-800 disabled:opacity-45"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Buat Token Ekstensi
            </button>
          </form>

          {createdPlaintext && (
            <div className="mt-3 rounded border border-[#141414] bg-[#F3F3EF] p-3 text-xs">
              <p className="font-semibold text-[#141414]">
                Salin token ini sekarang (hanya ditampilkan sekali):
              </p>
              <div className="mt-1.5 flex items-center gap-2">
                <code className="font-mono-data flex-1 truncate rounded bg-white px-2 py-1.5 text-[11px]">
                  {createdPlaintext}
                </code>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(createdPlaintext);
                    showToast({ message: "Token disalin.", tone: "success" });
                  }}
                  className="inline-flex min-h-[32px] items-center gap-1 rounded border border-[#C9C9C0] bg-white px-2.5 text-[11px] font-semibold"
                >
                  <Copy className="h-3 w-3" aria-hidden="true" />
                  Salin
                </button>
              </div>
            </div>
          )}

          {tokens.length > 0 && (
            <ul className="mt-3 divide-y divide-[#DFDFD8] rounded border border-[#DFDFD8]">
              {tokens.map((t) => (
                <li
                  key={t.id}
                  className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <KeyRound className="h-3.5 w-3.5 shrink-0 text-[#52524E]" aria-hidden="true" />
                    <span className="truncate font-semibold text-[#141414]">{t.label}</span>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleRevoke(t.id)}
                    className="inline-flex min-h-[30px] items-center gap-1 rounded border border-[#C9C9C0] px-2 text-[11px] font-semibold text-[#52524E] hover:border-[#141414] hover:text-[#141414]"
                  >
                    <Trash2 className="h-3 w-3" aria-hidden="true" />
                    Cabut
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
