"use client";

import React, { useState } from "react";
import { ChevronDown, ChevronUp, Copy, FolderKanban, Link2, Trash2 } from "lucide-react";

interface ClientPortalSummary {
  id: string;
  name: string;
  company: string | null;
  email: string | null;
  portal_token: string;
}

interface AssignableProject {
  id: string;
  title: string;
  client_id?: string | null;
}

interface ClientsPortalCardProps {
  projects: AssignableProject[];
}

export function ClientsPortalCard({ projects }: ClientsPortalCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [clients, setClients] = useState<ClientPortalSummary[]>([]);
  const [assignments, setAssignments] = useState<Record<string, string>>({});
  const [name, setName] = useState("");
  const [company, setCompany] = useState("");
  const [email, setEmail] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function loadClients() {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/clients");
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data.error || "Gagal memuat portal klien.");
        return;
      }
      setClients(data.clients ?? []);
      const initialAssign: Record<string, string> = {};
      for (const p of projects) {
        if (p.client_id) initialAssign[p.id] = p.client_id;
      }
      setAssignments(initialAssign);
    } finally {
      setLoading(false);
    }
  }

  function handleToggle() {
    const next = !expanded;
    setExpanded(next);
    if (next && clients.length === 0) {
      void loadClients();
    }
  }

  async function handleCreateClient(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/clients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          company: company.trim() || undefined,
          email: email.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data.error || "Gagal membuat portal klien.");
        return;
      }
      setName("");
      setCompany("");
      setEmail("");
      setClients((prev) => [data.client, ...prev]);
    } finally {
      setBusy(false);
    }
  }

  async function handleAssign(projectId: string, clientId: string) {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/clients", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          assignProjectId: projectId,
          clientId: clientId || null,
        }),
      });
      if (!res.ok) {
        setErrorMsg("Gagal menautkan proyek ke klien.");
        return;
      }
      setAssignments((prev) => ({ ...prev, [projectId]: clientId }));
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteClient(id: string) {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/clients?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      if (!res.ok) {
        setErrorMsg("Gagal menghapus klien.");
        return;
      }
      setClients((prev) => prev.filter((c) => c.id !== id));
    } finally {
      setBusy(false);
    }
  }

  async function copyPortalUrl(portalToken: string, id: string) {
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    try {
      await navigator.clipboard.writeText(`${origin}/c/${portalToken}`);
      setCopiedId(id);
      setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1500);
    } catch {
      // Clipboard denied cleanly
    }
  }

  return (
    <section className="mt-8 rounded-lg border border-[#C9C9C0] bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold">
            <FolderKanban className="h-4 w-4" aria-hidden="true" />
            Portal Klien Persisten (/c/...)
          </h2>
          <p className="mt-1 text-xs text-[#52524E]">
            Gabungkan seluruh proyek, riwayat ACC, dan tagihan dalam 1 link kantor khusus per klien.
          </p>
        </div>
        <button
          type="button"
          onClick={handleToggle}
          aria-expanded={expanded}
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded border border-[#C9C9C0] px-3 text-xs font-semibold hover:border-[#141414]"
        >
          <span>{expanded ? "Tutup" : "Kelola Portal Klien"}</span>
          {expanded ? (
            <ChevronUp className="h-3.5 w-3.5" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" />
          )}
        </button>
      </div>

      {expanded && (
        <div className="mt-4 space-y-4 border-t border-[#DFDFD8] pt-4">
          <form onSubmit={handleCreateClient} className="grid gap-2 sm:grid-cols-3">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Nama Klien (mis. Budi)"
              aria-label="Nama klien portal"
              className="min-h-[38px] rounded border border-[#C9C9C0] px-3 text-xs"
            />
            <input
              value={company}
              onChange={(e) => setCompany(e.target.value)}
              placeholder="Perusahaan (mis. KopiKita)"
              aria-label="Perusahaan klien"
              className="min-h-[38px] rounded border border-[#C9C9C0] px-3 text-xs"
            />
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email klien (opsional)"
              aria-label="Email klien portal"
              className="min-h-[38px] rounded border border-[#C9C9C0] px-3 text-xs"
            />
            <div className="sm:col-span-3">
              <button
                type="submit"
                disabled={busy || !name.trim()}
                className="min-h-[36px] rounded bg-[#141414] px-4 text-xs font-semibold text-[#F3F3EF] hover:bg-neutral-800 disabled:opacity-40"
              >
                {busy ? "Menyimpan..." : "Buat Portal Klien"}
              </button>
            </div>
          </form>

          {loading ? (
            <p className="text-xs text-[#787872]">Memuat daftar portal klien...</p>
          ) : clients.length === 0 ? (
            <p className="text-xs text-[#787872]">Belum ada portal klien dibuat.</p>
          ) : (
            <div className="space-y-2">
              {clients.map((c) => (
                <div
                  key={c.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#DFDFD8] bg-[#FAFAF8] px-3 py-2 text-xs"
                >
                  <div>
                    <p className="font-semibold">
                      {c.name}
                      {c.company ? ` — ${c.company}` : ""}
                    </p>
                    <p className="font-mono-data text-[11px] text-[#52524E]">/c/{c.portal_token}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void copyPortalUrl(c.portal_token, c.id)}
                      className="inline-flex items-center gap-1 rounded border border-[#C9C9C0] bg-white px-2.5 py-1 text-[11px] font-semibold hover:border-[#141414]"
                    >
                      <Copy className="h-3 w-3" />
                      {copiedId === c.id ? "Disalin" : "Salin Link"}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleDeleteClient(c.id)}
                      aria-label={`Hapus portal ${c.name}`}
                      className="inline-flex items-center gap-1 font-semibold text-rose-700 hover:underline disabled:opacity-40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {clients.length > 0 && projects.length > 0 && (
            <div className="space-y-1.5 border-t border-[#DFDFD8] pt-3">
              <p className="flex items-center gap-1 text-xs font-semibold text-[#52524E]">
                <Link2 className="h-3.5 w-3.5" />
                Tautkan Proyek ke Portal Klien:
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                {projects.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-2 rounded border border-[#DFDFD8] px-2.5 py-1.5 text-xs"
                  >
                    <span className="truncate font-medium">{p.title}</span>
                    <select
                      aria-label={`Portal untuk ${p.title}`}
                      value={assignments[p.id] ?? p.client_id ?? ""}
                      disabled={busy}
                      onChange={(e) => void handleAssign(p.id, e.target.value)}
                      className="max-w-[140px] rounded border border-[#C9C9C0] bg-white px-2 py-1 text-[11px]"
                    >
                      <option value="">Belum ditautkan</option>
                      {clients.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            </div>
          )}

          {errorMsg && <p className="text-xs font-medium text-rose-700">{errorMsg}</p>}
        </div>
      )}
    </section>
  );
}
