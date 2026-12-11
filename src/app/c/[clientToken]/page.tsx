"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { CheckCircle2, ExternalLink, FolderKanban, Receipt } from "lucide-react";
import { StatusBadge } from "@/components/atoms/StatusBadge";
import { formatIdr } from "@/lib/future/contract-quota";
import { formatIndonesianDateTime } from "@/lib/utils/dates";
import type { VersionStatus, WhiteLabelBranding } from "@/lib/domain/types";

interface PortalData {
  client: { id: string; name: string; company: string | null };
  studioName: string | null;
  branding?: WhiteLabelBranding;
  projects: {
    id: string;
    title: string;
    share_token: string;
    has_passcode: boolean;
    archived_at: string | null;
    latest_version: {
      id: string;
      label: string;
      status: VersionStatus;
      approved_by_name: string | null;
      approved_at: string | null;
    } | null;
    approved_versions: {
      id: string;
      label: string;
      approved_by_name: string | null;
      approved_at: string | null;
    }[];
  }[];
  changeOrders: {
    id: string;
    project_id: string;
    title: string;
    amount_idr: number;
    status: string;
    created_at: string;
  }[];
  paymentInvoices: {
    id: string;
    project_id: string;
    title: string;
    amount_idr: number;
    status: string;
    payment_url: string | null;
    paid_at: string | null;
  }[];
}

export default function ClientPortalPage() {
  const { clientToken } = useParams<{ clientToken: string }>();
  const [data, setData] = useState<PortalData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetch(`/api/portal/${clientToken}`)
      .then(async (res) => {
        const d = await res.json().catch(() => ({}));
        if (!active) return;
        if (!res.ok) {
          setError(d.error || "Portal klien tidak ditemukan.");
          return;
        }
        setData(d as PortalData);
      })
      .catch(() => {
        if (active) setError("Gagal memuat portal klien.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [clientToken]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F3F3EF] p-6 text-sm text-[#52524E]">
        Memuat Portal Klien...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#F3F3EF] p-6 text-center text-[#141414]">
        <div className="max-w-md rounded-xl border border-[#C9C9C0] bg-white p-6 shadow-sm">
          <h1 className="text-lg font-bold">Portal Tidak Tersedia</h1>
          <p className="mt-2 text-xs text-[#52524E]">{error || "Link portal tidak valid."}</p>
          <Link
            href="/"
            className="mt-4 inline-flex min-h-[38px] items-center rounded bg-[#141414] px-4 text-xs font-semibold text-[#F3F3EF]"
          >
            Kembali ke Beranda
          </Link>
        </div>
      </div>
    );
  }

  const accent = data.branding?.brandAccentColor || "#141414";
  const approvedCount = data.projects.filter((p) => p.latest_version?.status === "approved").length;
  const projectTitleById = new Map(data.projects.map((p) => [p.id, p.title]));

  return (
    <div className="min-h-screen bg-[#F3F3EF] text-[#141414]">
      <header
        className="border-b border-[#DFDFD8] bg-white"
        style={{ borderTop: `4px solid ${accent}` }}
      >
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            {data.branding?.brandLogoUrl ? (
              <img
                src={data.branding.brandLogoUrl}
                alt={data.studioName || "Studio"}
                className="h-8 max-w-[140px] object-contain"
              />
            ) : !data.branding?.hideSignoffBadge ? (
              <img src="/brand/signoff-lockup-light.svg" alt="SignOff" className="h-6" />
            ) : null}
            <div>
              <p className="text-xs font-semibold text-[#52524E]">
                {data.studioName || "Client Office"}
              </p>
              <h1 className="text-lg font-bold">
                Portal Klien — {data.client.name}
                {data.client.company ? ` (${data.client.company})` : ""}
              </h1>
            </div>
          </div>
          <span className="rounded-full border border-[#DFDFD8] bg-[#FAFAF8] px-3 py-1 text-xs font-semibold text-[#52524E]">
            {data.projects.length} Proyek · {approvedCount} ACC
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-6 px-4 py-7 sm:px-6">
        <section className="space-y-3">
          <h2 className="flex items-center gap-2 text-base font-bold">
            <FolderKanban className="h-4 w-4" aria-hidden="true" />
            Daftar Proyek Desain
          </h2>
          {data.projects.length === 0 ? (
            <div className="rounded-lg border border-[#DFDFD8] bg-white p-6 text-center text-xs text-[#52524E]">
              Belum ada proyek yang ditautkan ke portal ini.
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {data.projects.map((p) => (
                <div
                  key={p.id}
                  className="flex flex-col justify-between rounded-lg border border-[#DFDFD8] bg-white p-4 shadow-xs"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-bold">{p.title}</h3>
                      {p.latest_version && <StatusBadge status={p.latest_version.status} />}
                    </div>
                    <p className="font-mono-data mt-1 text-xs text-[#52524E]">
                      {p.latest_version
                        ? `Versi terbaru: ${p.latest_version.label}`
                        : "Menunggu upload"}
                    </p>
                    {p.approved_versions.length > 0 && (
                      <div className="mt-2 space-y-1">
                        {p.approved_versions.map((av) => (
                          <p
                            key={av.id}
                            className="flex items-center gap-1 text-[11px] font-medium text-emerald-700"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>
                              ACC {av.label}
                              {av.approved_by_name ? ` oleh ${av.approved_by_name}` : ""}
                              {av.approved_at
                                ? ` · ${formatIndonesianDateTime(av.approved_at)}`
                                : ""}
                            </span>
                          </p>
                        ))}
                      </div>
                    )}
                  </div>
                  <Link
                    href={`/r/${p.share_token}`}
                    style={{ backgroundColor: accent }}
                    className="mt-4 inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded px-3 text-xs font-semibold text-white"
                  >
                    <span>Buka Ruang Review</span>
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
              ))}
            </div>
          )}
        </section>

        {(data.changeOrders.length > 0 || data.paymentInvoices.length > 0) && (
          <section className="space-y-3">
            <h2 className="flex items-center gap-2 text-base font-bold">
              <Receipt className="h-4 w-4" aria-hidden="true" />
              Ringkasan Change Order &amp; Tagihan
            </h2>
            <div className="space-y-2">
              {data.changeOrders.map((co) => (
                <div
                  key={co.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#DFDFD8] bg-white px-4 py-3 text-xs"
                >
                  <div>
                    <p className="font-semibold">
                      {co.title}{" "}
                      <span className="font-normal text-[#52524E]">
                        ({projectTitleById.get(co.project_id) || "Proyek"})
                      </span>
                    </p>
                    <p className="font-mono-data text-[#52524E]">{formatIdr(co.amount_idr)}</p>
                  </div>
                  <span className="rounded border border-[#DFDFD8] bg-[#FAFAF8] px-2 py-0.5 text-[11px] font-semibold">
                    {co.status === "accepted"
                      ? "Disetujui"
                      : co.status === "declined"
                        ? "Ditolak"
                        : "Menunggu ACC"}
                  </span>
                </div>
              ))}

              {data.paymentInvoices.map((inv) => (
                <div
                  key={inv.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#DFDFD8] bg-white px-4 py-3 text-xs"
                >
                  <div>
                    <p className="font-semibold">
                      {inv.title}{" "}
                      <span className="font-normal text-[#52524E]">
                        ({projectTitleById.get(inv.project_id) || "Proyek"})
                      </span>
                    </p>
                    <p className="font-mono-data text-[#52524E]">{formatIdr(inv.amount_idr)}</p>
                  </div>
                  <span
                    className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                      inv.status === "paid"
                        ? "bg-emerald-100 text-emerald-800"
                        : inv.status === "pending_proof"
                          ? "bg-amber-100 text-amber-800"
                          : "bg-slate-100 text-slate-700"
                    }`}
                  >
                    {inv.status === "paid"
                      ? "Lunas"
                      : inv.status === "pending_proof"
                        ? "Menunggu Verifikasi"
                        : inv.status === "rejected"
                          ? "Bukti Ditolak"
                          : "Belum Dibayar"}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
