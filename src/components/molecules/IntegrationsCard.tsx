"use client";

import React, { useState } from "react";
import { ChevronDown, ChevronUp, GitBranch, Trash2 } from "lucide-react";
import type { TaskIntegrationProvider } from "@/lib/domain/types";

interface IntegrationSummary {
  provider: TaskIntegrationProvider;
  target_label: string | null;
  updated_at: string;
}

const PROVIDER_LABELS: Record<TaskIntegrationProvider, string> = {
  github: "GitHub Issues",
  linear: "Linear",
  trello: "Trello",
};

export function IntegrationsCard() {
  const [expanded, setExpanded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [items, setItems] = useState<IntegrationSummary[]>([]);
  const [provider, setProvider] = useState<TaskIntegrationProvider>("github");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Provider credential fields (cleared after save so secrets don't stay in memory)
  const [ghOwner, setGhOwner] = useState("");
  const [ghRepo, setGhRepo] = useState("");
  const [ghToken, setGhToken] = useState("");
  const [linApiKey, setLinApiKey] = useState("");
  const [linTeamId, setLinTeamId] = useState("");
  const [linLabel, setLinLabel] = useState("");
  const [trApiKey, setTrApiKey] = useState("");
  const [trToken, setTrToken] = useState("");
  const [trListId, setTrListId] = useState("");
  const [trLabel, setTrLabel] = useState("");

  async function loadIntegrations() {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/integrations");
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setItems(data.integrations ?? []);
      } else {
        setErrorMsg(data.error || "Gagal memuat integrasi.");
      }
    } finally {
      setLoading(false);
    }
  }

  function handleToggle() {
    const next = !expanded;
    setExpanded(next);
    if (next && items.length === 0) {
      void loadIntegrations();
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);

    const payload =
      provider === "github"
        ? {
            provider,
            config: { owner: ghOwner, repo: ghRepo, token: ghToken },
          }
        : provider === "linear"
          ? {
              provider,
              targetLabel: linLabel || undefined,
              config: { apiKey: linApiKey, teamId: linTeamId },
            }
          : {
              provider,
              targetLabel: trLabel || undefined,
              config: { apiKey: trApiKey, token: trToken, listId: trListId },
            };

    try {
      const res = await fetch("/api/integrations", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data.error || "Gagal menyimpan integrasi.");
        return;
      }
      setStatusMsg(`${PROVIDER_LABELS[provider]} berhasil dihubungkan secara terenkripsi.`);
      setGhToken("");
      setLinApiKey("");
      setTrApiKey("");
      setTrToken("");
      await loadIntegrations();
    } finally {
      setBusy(false);
    }
  }

  async function handleDisconnect(targetProvider: TaskIntegrationProvider) {
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch(`/api/integrations?provider=${encodeURIComponent(targetProvider)}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        setErrorMsg("Gagal memutus integrasi.");
        return;
      }
      setItems((prev) => prev.filter((item) => item.provider !== targetProvider));
      setStatusMsg(`${PROVIDER_LABELS[targetProvider]} diputuskan.`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-lg border border-[#C9C9C0] bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold">
            <GitBranch className="h-4 w-4" aria-hidden="true" />
            Integrasi Developer Task (GitHub, Linear, Trello)
          </h2>
          <p className="mt-1 text-xs text-[#52524E]">
            Token disimpan terenkripsi AES-256-GCM di server untuk export pin revisi langsung jadi
            issue atau card.
          </p>
        </div>
        <button
          type="button"
          onClick={handleToggle}
          aria-expanded={expanded}
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded border border-[#C9C9C0] px-3 text-xs font-semibold hover:border-[#141414]"
        >
          <span>{expanded ? "Tutup" : "Kelola Integrasi Task"}</span>
          {expanded ? (
            <ChevronUp className="h-3.5 w-3.5" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" />
          )}
        </button>
      </div>

      {expanded && (
        <div className="mt-4 space-y-4 border-t border-[#DFDFD8] pt-4">
          {loading ? (
            <p className="text-xs text-[#787872]">Memuat integrasi tersambung...</p>
          ) : (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-[#52524E]">Tersambung saat ini:</p>
              {items.length === 0 ? (
                <p className="text-xs text-[#787872]">Belum ada integrasi task tersimpan.</p>
              ) : (
                items.map((item) => (
                  <div
                    key={item.provider}
                    className="flex items-center justify-between gap-2 rounded border border-[#DFDFD8] bg-[#FAFAF8] px-3 py-2 text-xs"
                  >
                    <div>
                      <span className="font-semibold text-[#141414]">
                        {PROVIDER_LABELS[item.provider]}
                      </span>{" "}
                      <span className="font-mono-data text-[#52524E]">
                        {item.target_label ?? ""}
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleDisconnect(item.provider)}
                      aria-label={`Putus ${PROVIDER_LABELS[item.provider]}`}
                      className="inline-flex items-center gap-1 font-semibold text-rose-700 hover:underline disabled:opacity-40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Putus
                    </button>
                  </div>
                ))
              )}
            </div>
          )}

          <form onSubmit={handleSave} className="space-y-3 rounded border border-[#DFDFD8] p-3">
            <div className="flex gap-1.5">
              {(["github", "linear", "trello"] as TaskIntegrationProvider[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setProvider(p)}
                  aria-pressed={provider === p}
                  className={`min-h-[32px] rounded px-3 text-xs font-semibold ${
                    provider === p
                      ? "bg-[#141414] text-[#F3F3EF]"
                      : "border border-[#C9C9C0] bg-white text-[#52524E]"
                  }`}
                >
                  {PROVIDER_LABELS[p]}
                </button>
              ))}
            </div>

            {provider === "github" && (
              <div className="grid gap-2 sm:grid-cols-2">
                <input
                  value={ghOwner}
                  onChange={(e) => setGhOwner(e.target.value)}
                  placeholder="Owner / Org (mis. studio-kita)"
                  aria-label="GitHub Owner"
                  className="min-h-[38px] rounded border border-[#C9C9C0] px-3 text-xs"
                />
                <input
                  value={ghRepo}
                  onChange={(e) => setGhRepo(e.target.value)}
                  placeholder="Nama Repository (mis. web-klien)"
                  aria-label="GitHub Repo"
                  className="min-h-[38px] rounded border border-[#C9C9C0] px-3 text-xs"
                />
                <input
                  type="password"
                  value={ghToken}
                  onChange={(e) => setGhToken(e.target.value)}
                  placeholder="Personal Access Token (Issues Write)"
                  aria-label="GitHub Token"
                  className="min-h-[38px] rounded border border-[#C9C9C0] px-3 text-xs sm:col-span-2"
                />
              </div>
            )}

            {provider === "linear" && (
              <div className="grid gap-2 sm:grid-cols-2">
                <input
                  value={linTeamId}
                  onChange={(e) => setLinTeamId(e.target.value)}
                  placeholder="Linear Team ID"
                  aria-label="Linear Team ID"
                  className="min-h-[38px] rounded border border-[#C9C9C0] px-3 text-xs"
                />
                <input
                  value={linLabel}
                  onChange={(e) => setLinLabel(e.target.value)}
                  placeholder="Label opsional (mis. Engineering)"
                  aria-label="Linear Team Label"
                  className="min-h-[38px] rounded border border-[#C9C9C0] px-3 text-xs"
                />
                <input
                  type="password"
                  value={linApiKey}
                  onChange={(e) => setLinApiKey(e.target.value)}
                  placeholder="Linear API Key"
                  aria-label="Linear API Key"
                  className="min-h-[38px] rounded border border-[#C9C9C0] px-3 text-xs sm:col-span-2"
                />
              </div>
            )}

            {provider === "trello" && (
              <div className="grid gap-2 sm:grid-cols-2">
                <input
                  value={trListId}
                  onChange={(e) => setTrListId(e.target.value)}
                  placeholder="Trello List ID"
                  aria-label="Trello List ID"
                  className="min-h-[38px] rounded border border-[#C9C9C0] px-3 text-xs"
                />
                <input
                  value={trLabel}
                  onChange={(e) => setTrLabel(e.target.value)}
                  placeholder="Label board/list opsional"
                  aria-label="Trello Board Label"
                  className="min-h-[38px] rounded border border-[#C9C9C0] px-3 text-xs"
                />
                <input
                  type="password"
                  value={trApiKey}
                  onChange={(e) => setTrApiKey(e.target.value)}
                  placeholder="Trello API Key"
                  aria-label="Trello API Key"
                  className="min-h-[38px] rounded border border-[#C9C9C0] px-3 text-xs"
                />
                <input
                  type="password"
                  value={trToken}
                  onChange={(e) => setTrToken(e.target.value)}
                  placeholder="Trello Token"
                  aria-label="Trello Token"
                  className="min-h-[38px] rounded border border-[#C9C9C0] px-3 text-xs"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="min-h-[36px] rounded bg-[#141414] px-4 text-xs font-semibold text-[#F3F3EF] hover:bg-neutral-800 disabled:opacity-40"
            >
              {busy ? "Menyimpan..." : `Simpan ${PROVIDER_LABELS[provider]}`}
            </button>
          </form>

          {errorMsg && <p className="text-xs font-medium text-rose-700">{errorMsg}</p>}
          {statusMsg && <p className="text-xs font-medium text-emerald-700">{statusMsg}</p>}
        </div>
      )}
    </div>
  );
}
