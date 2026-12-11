"use client";

import React, { useState } from "react";
import { ChevronDown, ChevronUp, Palette, Trash2 } from "lucide-react";
import type { WhiteLabelBranding } from "@/lib/domain/types";

export function WhiteLabelBrandingCard() {
  const [expanded, setExpanded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);

  const [accentColor, setAccentColor] = useState("");
  const [customDomain, setCustomDomain] = useState("");
  const [hideBadge, setHideBadge] = useState(false);
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [pendingLogoBase64, setPendingLogoBase64] = useState<string | null>(null);
  const [removeLogo, setRemoveLogo] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  async function loadBranding() {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/account/branding");
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data.error || "Gagal memuat pengaturan branding.");
        return;
      }
      const b = (data.branding ?? {}) as WhiteLabelBranding;
      setAccentColor(b.brandAccentColor ?? "");
      setCustomDomain(b.customDomain ?? "");
      setHideBadge(Boolean(b.hideSignoffBadge));
      setLogoUrl(b.brandLogoUrl ?? null);
      setLoaded(true);
    } finally {
      setLoading(false);
    }
  }

  function handleToggle() {
    const next = !expanded;
    setExpanded(next);
    if (next && !loaded) {
      void loadBranding();
    }
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setPendingLogoBase64(reader.result);
        setRemoveLogo(false);
        setLogoUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/account/branding", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          brandAccentColor: accentColor.trim() || null,
          customDomain: customDomain.trim() || null,
          hideSignoffBadge: hideBadge,
          ...(removeLogo
            ? { removeLogo: true }
            : pendingLogoBase64
              ? { logoBase64: pendingLogoBase64 }
              : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data.error || "Gagal menyimpan white-label branding.");
        return;
      }
      const b = (data.branding ?? {}) as WhiteLabelBranding;
      setAccentColor(b.brandAccentColor ?? "");
      setCustomDomain(b.customDomain ?? "");
      setHideBadge(Boolean(b.hideSignoffBadge));
      setLogoUrl(b.brandLogoUrl ?? null);
      setPendingLogoBase64(null);
      setRemoveLogo(false);
      setStatusMsg("Pengaturan white-label berhasil disimpan.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-lg border border-[#C9C9C0] bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold">
            <Palette className="h-4 w-4" aria-hidden="true" />
            Custom White-Label Branding
          </h2>
          <p className="mt-1 text-xs text-[#52524E]">
            Pasang logo studio, warna aksen tombol, dan custom domain pada halaman review klien.
          </p>
        </div>
        <button
          type="button"
          onClick={handleToggle}
          aria-expanded={expanded}
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded border border-[#C9C9C0] px-3 text-xs font-semibold hover:border-[#141414]"
        >
          <span>{expanded ? "Tutup" : "Atur White-Label"}</span>
          {expanded ? (
            <ChevronUp className="h-3.5 w-3.5" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" />
          )}
        </button>
      </div>

      {expanded && (
        <form onSubmit={handleSave} className="mt-4 space-y-3 border-t border-[#DFDFD8] pt-4">
          {loading ? (
            <p className="text-xs text-[#787872]">Memuat konfigurasi branding...</p>
          ) : (
            <>
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold">
                  Logo Studio (PNG / JPG / WebP, maks 512 KB)
                </label>
                <div className="flex flex-wrap items-center gap-3">
                  {logoUrl && !removeLogo && (
                    <img
                      src={logoUrl}
                      alt="Preview Logo Studio"
                      className="h-9 max-w-[160px] rounded border border-[#DFDFD8] bg-[#FAFAF8] object-contain p-1"
                    />
                  )}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    aria-label="Upload logo studio"
                    onChange={handleFileChange}
                    className="text-xs"
                  />
                  {logoUrl && !removeLogo && (
                    <button
                      type="button"
                      onClick={() => {
                        setRemoveLogo(true);
                        setPendingLogoBase64(null);
                        setLogoUrl(null);
                      }}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700 hover:underline"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Hapus Logo
                    </button>
                  )}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold" htmlFor="brand-accent-hex">
                    Warna Aksen (#RRGGBB)
                  </label>
                  <input
                    id="brand-accent-hex"
                    value={accentColor}
                    onChange={(e) => setAccentColor(e.target.value)}
                    placeholder="#0EA5E9"
                    className="font-mono-data mt-1 min-h-[38px] w-full rounded border border-[#C9C9C0] px-3 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold" htmlFor="brand-custom-domain">
                    Custom Domain (CNAME ke Vercel)
                  </label>
                  <input
                    id="brand-custom-domain"
                    value={customDomain}
                    onChange={(e) => setCustomDomain(e.target.value)}
                    placeholder="review.studio-kamu.id"
                    className="font-mono-data mt-1 min-h-[38px] w-full rounded border border-[#C9C9C0] px-3 text-xs"
                  />
                </div>
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-xs text-[#141414]">
                <input
                  type="checkbox"
                  checked={hideBadge}
                  onChange={(e) => setHideBadge(e.target.checked)}
                  className="h-4 w-4 rounded border-[#C9C9C0]"
                />
                <span>Sembunyikan logo SignOff dari ruang review klien (Full White-Label)</span>
              </label>

              <button
                type="submit"
                disabled={busy}
                className="min-h-[36px] rounded bg-[#141414] px-4 text-xs font-semibold text-[#F3F3EF] hover:bg-neutral-800 disabled:opacity-40"
              >
                {busy ? "Menyimpan..." : "Simpan White-Label"}
              </button>
            </>
          )}

          {errorMsg && <p className="text-xs font-medium text-rose-700">{errorMsg}</p>}
          {statusMsg && <p className="text-xs font-medium text-emerald-700">{statusMsg}</p>}
        </form>
      )}
    </div>
  );
}
