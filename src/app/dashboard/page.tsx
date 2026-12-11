"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Archive, ArchiveRestore, Plus, Search, Trash2 } from "lucide-react";
import { OwnerHeader } from "@/components/organisms/OwnerHeader";
import { StatusBadge } from "@/components/atoms/StatusBadge";
import { ContractQuotaBadge } from "@/components/atoms/ContractQuotaBadge";
import { InlineError } from "@/components/atoms/InlineError";
import { CreateProjectModal } from "@/components/molecules/CreateProjectModal";
import { DeleteProjectDialog } from "@/components/molecules/DeleteProjectDialog";
import { ClientsPortalCard } from "@/components/molecules/ClientsPortalCard";
import { useToast } from "@/components/providers/ToastProvider";
import { computeRevisionQuota } from "@/lib/future/contract-quota";
import { formatRelativeTime, getDeadlineState } from "@/lib/utils/dates";
import type { ContractConfig, VersionStatus } from "@/lib/domain/types";

interface DashboardProject {
  id: string;
  title: string;
  client_name: string | null;
  client_id?: string | null;
  contract_config?: ContractConfig | null;
  review_due_at: string | null;
  archived_at: string | null;
  open_pin_count: number;
  new_feedback_count: number;
  last_activity_at: string;
  latest_version: {
    label: string;
    status: VersionStatus;
    version_number?: number;
    round_number?: number;
  } | null;
}

export default function DashboardPage() {
  const router = useRouter();
  const { showToast } = useToast();

  const [projects, setProjects] = useState<DashboardProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [accountLabel, setAccountLabel] = useState("Akun");
  const [tab, setTab] = useState<"active" | "archived">("active");
  const [statusFilter, setStatusFilter] = useState<
    "all" | "new_feedback" | "in_review" | "changes_requested" | "approved"
  >("all");
  const [search, setSearch] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<DashboardProject | null>(null);
  const [busyDelete, setBusyDelete] = useState(false);

  const loadData = useCallback(
    async (opts?: { silent?: boolean }) => {
      // Silent refreshes keep the list on screen (no skeleton flash, no error banner for a blip).
      const silent = opts?.silent ?? false;
      if (!silent) {
        setLoading(true);
        setError(null);
      }
      try {
        const [projRes, accRes] = await Promise.all([
          fetch("/api/projects"),
          fetch("/api/account"),
        ]);
        if (projRes.status === 401) {
          router.replace("/login?next=/dashboard");
          return;
        }
        if (!projRes.ok) {
          const d = await projRes.json().catch(() => ({}));
          throw new Error(d.error || "Gagal memuat proyek.");
        }
        const projData = await projRes.json();
        setProjects(projData.projects ?? []);

        if (accRes.ok) {
          const acc = await accRes.json();
          setAccountLabel(acc.studio_name || acc.email || "Akun");
        }
      } catch (err) {
        if (!silent) setError(err instanceof Error ? err.message : "Gagal memuat data.");
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [router]
  );

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Keep "N baru" badges current: refresh when the tab comes back into view, and every minute
  // while it is visible. No realtime subscription is needed for a list view.
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") void loadData({ silent: true });
    };
    const timer = setInterval(refresh, 60_000);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [loadData]);

  async function toggleArchive(proj: DashboardProject, archived: boolean) {
    const res = await fetch(`/api/projects/${proj.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ archived }),
    }).catch(() => null);
    if (!res || !res.ok) {
      showToast({ message: "Gagal mengubah status arsip.", tone: "error" });
      return;
    }
    await loadData();
    showToast({
      message: archived ? `"${proj.title}" diarsipkan.` : `"${proj.title}" dikembalikan ke Aktif.`,
      tone: "info",
      actionLabel: archived ? "Batalkan" : undefined,
      onAction: archived ? () => void toggleArchive(proj, false) : undefined,
    });
  }

  async function handlePermanentDelete(confirmTitle: string) {
    if (!deleteTarget) return;
    setBusyDelete(true);
    try {
      const res = await fetch(`/api/projects/${deleteTarget.id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmTitle }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast({ message: data.error || "Gagal menghapus proyek.", tone: "error" });
        return;
      }
      setDeleteTarget(null);
      await loadData();
      showToast({ message: "Proyek dihapus permanen.", tone: "info" });
    } catch {
      showToast({ message: "Koneksi gagal. Coba lagi.", tone: "error" });
    } finally {
      setBusyDelete(false);
    }
  }

  const activeProjects = projects.filter((p) => !p.archived_at);
  const filterCounts = {
    all: activeProjects.length,
    new_feedback: activeProjects.filter((p) => p.new_feedback_count > 0).length,
    in_review: activeProjects.filter((p) => p.latest_version?.status === "in_review").length,
    changes_requested: activeProjects.filter(
      (p) => p.latest_version?.status === "changes_requested"
    ).length,
    approved: activeProjects.filter((p) => p.latest_version?.status === "approved").length,
  };

  const filtered = projects.filter((p) => {
    const inTab = tab === "archived" ? Boolean(p.archived_at) : !p.archived_at;
    if (!inTab) return false;
    if (tab === "active") {
      if (statusFilter === "new_feedback" && p.new_feedback_count <= 0) return false;
      if (statusFilter === "in_review" && p.latest_version?.status !== "in_review") return false;
      if (
        statusFilter === "changes_requested" &&
        p.latest_version?.status !== "changes_requested"
      ) {
        return false;
      }
      if (statusFilter === "approved" && p.latest_version?.status !== "approved") return false;
    }
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return p.title.toLowerCase().includes(q) || (p.client_name ?? "").toLowerCase().includes(q);
  });

  const activeFilterPills: {
    key: "all" | "new_feedback" | "in_review" | "changes_requested" | "approved";
    label: string;
    count: number;
  }[] = [
    { key: "all", label: "Semua", count: filterCounts.all },
    { key: "new_feedback", label: "Feedback baru", count: filterCounts.new_feedback },
    { key: "in_review", label: "Sedang review", count: filterCounts.in_review },
    { key: "changes_requested", label: "Perlu revisi", count: filterCounts.changes_requested },
    { key: "approved", label: "Sudah ACC", count: filterCounts.approved },
  ];

  return (
    <div className="flex min-h-screen flex-col bg-[#F3F3EF] text-[#141414]">
      <OwnerHeader breadcrumb="Dashboard" accountLabel={accountLabel} />

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-7 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Proyek Review</h1>
            <p className="mt-1 text-sm text-[#52524E]">
              Kelola versi desain, feedback klien terbaru, dan status ACC.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded bg-[#141414] px-4 text-sm font-semibold text-[#F3F3EF] hover:bg-neutral-800"
          >
            <Plus className="h-4 w-4" /> Proyek baru
          </button>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setTab("active")}
              className={`min-h-[36px] rounded border px-3.5 text-xs font-semibold ${
                tab === "active"
                  ? "border-[#141414] bg-[#141414] text-[#F3F3EF]"
                  : "border-[#C9C9C0] bg-white text-[#141414]"
              }`}
            >
              Aktif
            </button>
            <button
              type="button"
              onClick={() => {
                setTab("archived");
                setStatusFilter("all");
              }}
              className={`min-h-[36px] rounded border px-3.5 text-xs font-semibold ${
                tab === "archived"
                  ? "border-[#141414] bg-[#141414] text-[#F3F3EF]"
                  : "border-[#C9C9C0] bg-white text-[#141414]"
              }`}
            >
              Arsip
            </button>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#787872]" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari judul atau nama klien..."
              className="min-h-[38px] w-full rounded border border-[#C9C9C0] bg-white pr-3 pl-9 text-sm"
            />
          </div>
        </div>

        {tab === "active" && activeProjects.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5" aria-label="Filter status proyek">
            {activeFilterPills.map((pill) => {
              const selected = statusFilter === pill.key;
              return (
                <button
                  key={pill.key}
                  type="button"
                  onClick={() => setStatusFilter(pill.key)}
                  className={`inline-flex min-h-[30px] items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition ${
                    selected
                      ? "border-[#141414] bg-[#141414] text-[#F3F3EF]"
                      : "border-[#DFDFD8] bg-white text-[#52524E] hover:border-[#141414] hover:text-[#141414]"
                  }`}
                >
                  <span>{pill.label}</span>
                  <span
                    className={`font-mono-data text-[10px] ${
                      selected ? "text-[#C9C9C0]" : "text-[#787872]"
                    }`}
                  >
                    {pill.count}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        <div className="mt-5 space-y-2.5">
          {loading ? (
            [1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-20 animate-pulse rounded-lg border border-[#DFDFD8] bg-white"
              />
            ))
          ) : error ? (
            <div className="rounded-lg border border-[#C9C9C0] bg-white p-6 text-center">
              <InlineError className="justify-center text-sm">{error}</InlineError>
              <button
                type="button"
                onClick={() => void loadData()}
                className="mt-3 rounded bg-[#141414] px-4 py-2 text-xs font-semibold text-[#F3F3EF]"
              >
                Coba lagi
              </button>
            </div>
          ) : filtered.length === 0 ? (
            <div className="rounded-lg border border-[#DFDFD8] bg-white p-8 text-center">
              {search.trim() || statusFilter !== "all" ? (
                <>
                  <p className="text-sm text-[#52524E]">
                    {search.trim()
                      ? `Tidak ada proyek untuk "${search}".`
                      : "Tidak ada proyek di filter status ini."}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearch("");
                      setStatusFilter("all");
                    }}
                    className="mt-3 rounded border border-[#C9C9C0] px-3.5 py-2 text-xs font-semibold"
                  >
                    Reset filter
                  </button>
                </>
              ) : tab === "archived" ? (
                <p className="text-sm text-[#52524E]">Belum ada proyek yang diarsip.</p>
              ) : (
                <>
                  <p className="font-semibold">Mulai proyek pertamamu dalam 3 langkah</p>
                  <p className="mt-1 text-xs text-[#52524E]">
                    Upload desain → Bagikan link ke klien → Kunci persetujuan ACC.
                  </p>
                  <div className="mt-4 flex justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => setCreateOpen(true)}
                      className="rounded bg-[#141414] px-4 py-2 text-xs font-semibold text-[#F3F3EF]"
                    >
                      Buat proyek pertama
                    </button>
                    <Link
                      href="/demo"
                      className="rounded border border-[#C9C9C0] px-4 py-2 text-xs font-semibold"
                    >
                      Lihat demo
                    </Link>
                  </div>
                </>
              )}
            </div>
          ) : (
            filtered.map((p) => {
              const dueState = getDeadlineState(p.review_due_at);
              const badgeCount = p.new_feedback_count > 99 ? "99+" : p.new_feedback_count;
              const isApproved = p.latest_version?.status === "approved";
              const quotaSummary = computeRevisionQuota(
                p.contract_config,
                p.latest_version
                  ? [
                      {
                        version_number: p.latest_version.version_number ?? 1,
                        round_number: p.latest_version.round_number ?? 0,
                      },
                    ]
                  : []
              );

              return (
                <div
                  key={p.id}
                  onClick={() => router.push(`/projects/${p.id}`)}
                  className={`flex cursor-pointer flex-col justify-between gap-3 rounded-lg border border-[#DFDFD8] bg-white p-4 transition hover:border-[#141414] sm:flex-row sm:items-center ${
                    isApproved ? "opacity-80" : ""
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      {/* A real link, so keyboard and screen-reader users can open the project too. */}
                      <Link
                        href={`/projects/${p.id}`}
                        onClick={(e) => e.stopPropagation()}
                        className="truncate text-base font-bold focus-visible:underline focus-visible:outline-none"
                      >
                        {p.title}
                      </Link>
                      {p.new_feedback_count > 0 && !p.archived_at && (
                        <span className="rounded-full bg-[#141414] px-2 py-0.5 text-[11px] font-bold text-[#F3F3EF]">
                          {badgeCount} baru
                        </span>
                      )}
                      {p.archived_at && (
                        <span className="rounded border border-[#DFDFD8] bg-[#F3F3EF] px-2 py-0.5 text-[11px] font-medium text-[#52524E]">
                          Diarsip (Read-only)
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-[#52524E]">
                      {p.client_name && <span>{p.client_name}</span>}
                      <span className="font-mono-data">
                        {p.latest_version ? p.latest_version.label : "Belum ada versi"}
                      </span>
                      <span>{p.open_pin_count} pin open</span>
                      {dueState === "past" && (
                        <span className="font-semibold text-[#141414] underline decoration-dotted underline-offset-2">
                          Lewat tenggat
                        </span>
                      )}
                      <span>Aktif {formatRelativeTime(p.last_activity_at)}</span>
                    </div>
                    {quotaSummary.configured && (
                      <div className="mt-2">
                        <ContractQuotaBadge summary={quotaSummary} variant="light" />
                      </div>
                    )}
                  </div>

                  <div
                    className="flex flex-wrap items-center gap-2"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {p.latest_version && <StatusBadge status={p.latest_version.status} />}
                    <button
                      type="button"
                      onClick={() => void toggleArchive(p, !p.archived_at)}
                      aria-label={p.archived_at ? "Kembalikan proyek" : "Arsipkan proyek"}
                      className="inline-flex min-h-[38px] items-center gap-1 rounded border border-[#C9C9C0] px-2.5 text-xs font-semibold hover:bg-[#FAFAF8]"
                    >
                      {p.archived_at ? (
                        <>
                          <ArchiveRestore className="h-3.5 w-3.5" /> Kembalikan
                        </>
                      ) : (
                        <>
                          <Archive className="h-3.5 w-3.5" /> Arsipkan
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(p)}
                      aria-label="Hapus permanen"
                      className="inline-flex min-h-[38px] items-center rounded border border-[#141414] px-2.5 text-xs font-semibold text-[#141414] hover:bg-[#141414] hover:text-[#F3F3EF]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {!loading && !error && <ClientsPortalCard projects={projects} />}
      </main>

      <CreateProjectModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={(projectId) => {
          setCreateOpen(false);
          router.push(`/projects/${projectId}`);
        }}
      />

      <DeleteProjectDialog
        open={Boolean(deleteTarget)}
        projectTitle={deleteTarget?.title ?? ""}
        busy={busyDelete}
        onClose={() => setDeleteTarget(null)}
        onArchiveInstead={async () => {
          if (!deleteTarget) return;
          await toggleArchive(deleteTarget, true);
          setDeleteTarget(null);
        }}
        onConfirmDelete={handlePermanentDelete}
      />
    </div>
  );
}
