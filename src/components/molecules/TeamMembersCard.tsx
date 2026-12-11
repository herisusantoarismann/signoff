"use client";

import React, { useState } from "react";
import { ChevronDown, ChevronUp, Trash2, Users } from "lucide-react";
import type { TeamRole } from "@/lib/domain/types";

interface TeamMemberItem {
  id: string;
  member_email: string;
  member_name: string | null;
  role: TeamRole;
  status: string;
  created_at: string;
}

const ROLE_LABELS: Record<TeamRole, string> = {
  owner: "Owner",
  designer: "Designer",
  reviewer: "Reviewer",
};

export function TeamMembersCard() {
  const [expanded, setExpanded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [members, setMembers] = useState<TeamMemberItem[]>([]);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<"designer" | "reviewer">("designer");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  async function loadTeam() {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/team");
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data.error || "Gagal memuat anggota tim.");
        return;
      }
      setMembers(data.members ?? []);
    } finally {
      setLoading(false);
    }
  }

  function handleToggle() {
    const next = !expanded;
    setExpanded(next);
    if (next && members.length === 0) {
      void loadTeam();
    }
  }

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/team", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          name: name.trim() || undefined,
          role,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data.error || "Gagal mengundang anggota tim.");
        return;
      }
      setEmail("");
      setName("");
      setStatusMsg(`Undangan tim (${ROLE_LABELS[role]}) berhasil ditambahkan.`);
      await loadTeam();
    } finally {
      setBusy(false);
    }
  }

  async function handleChangeRole(id: string, nextRole: "designer" | "reviewer") {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/team", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, role: nextRole }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data.error || "Gagal mengubah peran anggota.");
        return;
      }
      setMembers((prev) => prev.map((m) => (m.id === id ? { ...m, role: nextRole } : m)));
    } finally {
      setBusy(false);
    }
  }

  async function handleRemove(id: string) {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/team?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      if (!res.ok) {
        setErrorMsg("Gagal mencabut akses anggota tim.");
        return;
      }
      setMembers((prev) => prev.filter((m) => m.id !== id));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-lg border border-[#C9C9C0] bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold">
            <Users className="h-4 w-4" aria-hidden="true" />
            Tim Studio & Peran (Designer / Reviewer)
          </h2>
          <p className="mt-1 text-xs text-[#52524E]">
            Undang rekan studio untuk berkolaborasi dan menulis catatan internal (tersembunyi dari
            klien).
          </p>
        </div>
        <button
          type="button"
          onClick={handleToggle}
          aria-expanded={expanded}
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded border border-[#C9C9C0] px-3 text-xs font-semibold hover:border-[#141414]"
        >
          <span>{expanded ? "Tutup" : "Kelola Tim Studio"}</span>
          {expanded ? (
            <ChevronUp className="h-3.5 w-3.5" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" />
          )}
        </button>
      </div>

      {expanded && (
        <div className="mt-4 space-y-4 border-t border-[#DFDFD8] pt-4">
          <form onSubmit={handleInvite} className="grid gap-2 sm:grid-cols-4">
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="rekan@studio.id"
              aria-label="Email anggota tim"
              className="min-h-[38px] rounded border border-[#C9C9C0] px-3 text-xs sm:col-span-2"
            />
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Nama (opsional)"
              aria-label="Nama anggota tim"
              className="min-h-[38px] rounded border border-[#C9C9C0] px-3 text-xs"
            />
            <select
              aria-label="Peran anggota tim"
              value={role}
              onChange={(e) => setRole(e.target.value as "designer" | "reviewer")}
              className="min-h-[38px] rounded border border-[#C9C9C0] bg-white px-2.5 text-xs"
            >
              <option value="designer">Designer</option>
              <option value="reviewer">Reviewer</option>
            </select>
            <div className="sm:col-span-4">
              <button
                type="submit"
                disabled={busy || !email.trim()}
                className="min-h-[36px] rounded bg-[#141414] px-4 text-xs font-semibold text-[#F3F3EF] hover:bg-neutral-800 disabled:opacity-40"
              >
                {busy ? "Menyimpan..." : "Tambah Anggota Tim"}
              </button>
            </div>
          </form>

          {loading ? (
            <p className="text-xs text-[#787872]">Memuat anggota tim...</p>
          ) : members.length === 0 ? (
            <p className="text-xs text-[#787872]">Belum ada anggota tim yang ditambahkan.</p>
          ) : (
            <div className="space-y-2">
              {members.map((m) => (
                <div
                  key={m.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#DFDFD8] bg-[#FAFAF8] px-3 py-2 text-xs"
                >
                  <div>
                    <p className="font-semibold text-[#141414]">
                      {m.member_name || m.member_email}
                    </p>
                    <p className="text-[11px] text-[#52524E]">
                      {m.member_email} · {m.status === "active" ? "Aktif" : "Menunggu login"}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      aria-label={`Ubah peran ${m.member_email}`}
                      value={m.role}
                      disabled={busy}
                      onChange={(e) =>
                        void handleChangeRole(m.id, e.target.value as "designer" | "reviewer")
                      }
                      className="rounded border border-[#C9C9C0] bg-white px-2 py-1 text-[11px]"
                    >
                      <option value="designer">Designer</option>
                      <option value="reviewer">Reviewer</option>
                    </select>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleRemove(m.id)}
                      aria-label={`Hapus ${m.member_email}`}
                      className="inline-flex items-center gap-1 font-semibold text-rose-700 hover:underline disabled:opacity-40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Cabut
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {errorMsg && <p className="text-xs font-medium text-rose-700">{errorMsg}</p>}
          {statusMsg && <p className="text-xs font-medium text-emerald-700">{statusMsg}</p>}
        </div>
      )}
    </div>
  );
}
