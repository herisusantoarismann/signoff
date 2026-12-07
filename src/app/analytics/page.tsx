"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, BarChart3, Clock, FolderKanban, Layers, Percent, Wallet } from "lucide-react";
import { OwnerHeader } from "@/components/organisms/OwnerHeader";
import { InlineError } from "@/components/atoms/InlineError";
import { useLocale } from "@/components/providers/LocaleProvider";
import { formatIdr } from "@/lib/future/contract-quota";
import type { BusinessAnalyticsSummary } from "@/lib/future/analytics";

export default function AnalyticsPage() {
  const router = useRouter();
  const { dict } = useLocale();
  const t = dict.analyticsPage;

  const [analytics, setAnalytics] = useState<BusinessAnalyticsSummary | null>(null);
  const [accountLabel, setAccountLabel] = useState("Akun");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [anaRes, accRes] = await Promise.all([fetch("/api/analytics"), fetch("/api/account")]);
      if (anaRes.status === 401) {
        router.replace("/login?next=/analytics");
        return;
      }
      if (!anaRes.ok) {
        const d = await anaRes.json().catch(() => ({}));
        throw new Error(d.error || "Gagal memuat analitik.");
      }
      const data = await anaRes.json();
      setAnalytics(data.analytics as BusinessAnalyticsSummary);

      if (accRes.ok) {
        const acc = await accRes.json();
        setAccountLabel(acc.studio_name || acc.email || "Akun");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat analitik.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  return (
    <div className="flex min-h-screen flex-col bg-[#F3F3EF] text-[#141414]">
      <OwnerHeader breadcrumb={dict.common.analytics} accountLabel={accountLabel} />

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-7 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">{t.title}</h1>
            <p className="mt-1 text-sm text-[#52524E]">{t.subtitle}</p>
          </div>
          <Link
            href="/dashboard"
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded border border-[#C9C9C0] bg-white px-3.5 text-xs font-semibold hover:border-[#141414]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t.backToDashboard}</span>
          </Link>
        </div>

        {loading ? (
          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div
                key={i}
                className="h-28 animate-pulse rounded-lg border border-[#DFDFD8] bg-white"
              />
            ))}
          </div>
        ) : error ? (
          <div className="mt-6 rounded-lg border border-[#C9C9C0] bg-white p-6 text-center">
            <InlineError className="justify-center text-sm">{error}</InlineError>
            <button
              type="button"
              onClick={() => void loadAnalytics()}
              className="mt-3 rounded bg-[#141414] px-4 py-2 text-xs font-semibold text-[#F3F3EF]"
            >
              {dict.common.retry}
            </button>
          </div>
        ) : analytics ? (
          <>
            <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <KpiCard
                icon={<FolderKanban className="h-4 w-4 text-[#52524E]" aria-hidden="true" />}
                label={t.totalProjects}
                value={String(analytics.totalProjects)}
                sub={`${analytics.approvedProjects} ${t.approvedProjects}`}
              />
              <KpiCard
                icon={<Clock className="h-4 w-4 text-[#52524E]" aria-hidden="true" />}
                label={t.avgDaysToApproval}
                value={
                  analytics.avgDaysToApproval !== null
                    ? `${analytics.avgDaysToApproval} ${t.daysUnit}`
                    : "—"
                }
                sub={`v1 → ACC`}
              />
              <KpiCard
                icon={<Layers className="h-4 w-4 text-[#52524E]" aria-hidden="true" />}
                label={t.avgRevisionRounds}
                value={`${analytics.avgRevisionRounds} ${t.roundsUnit}`}
                sub="v1 = 0"
              />
              <KpiCard
                icon={<Percent className="h-4 w-4 text-[#52524E]" aria-hidden="true" />}
                label={t.outOfScopeShare}
                value={`${analytics.outOfScopeSharePct}%`}
                sub={`${analytics.outOfScopePins} / ${analytics.totalSubmittedPins} pin`}
              />
              <KpiCard
                icon={<Wallet className="h-4 w-4 text-[#52524E]" aria-hidden="true" />}
                label={t.contractTotal}
                value={formatIdr(
                  analytics.totalContractValueIdr + analytics.acceptedChangeOrderTotalIdr
                )}
                sub={`+${formatIdr(analytics.acceptedChangeOrderTotalIdr)} addendum`}
              />
              <KpiCard
                icon={<BarChart3 className="h-4 w-4 text-[#52524E]" aria-hidden="true" />}
                label={t.approvedProjects}
                value={`${analytics.approvedProjects} / ${analytics.totalProjects}`}
                sub={`${analytics.activeProjects} aktif`}
              />
            </div>

            <section className="mt-6 rounded-lg border border-[#DFDFD8] bg-white p-5">
              <h2 className="text-sm font-bold text-[#141414]">{t.topCategoriesTitle}</h2>
              {analytics.totalSubmittedPins === 0 ? (
                <p className="mt-3 text-xs text-[#52524E]">{t.noData}</p>
              ) : (
                <div className="mt-4 space-y-3">
                  {analytics.topCategories.map((cat) => (
                    <div key={cat.category} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-[#141414]">
                          {dict.pinCategory[cat.category]}
                        </span>
                        <span className="font-mono-data text-[#52524E]">
                          {cat.count} ({cat.sharePct}%)
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-[#F3F3EF]">
                        <div
                          className="h-full bg-[#141414]"
                          style={{ width: `${Math.max(cat.count > 0 ? 4 : 0, cat.sharePct)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        ) : null}
      </main>
    </div>
  );
}

function KpiCard({
  icon,
  label,
  value,
  sub,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub: string;
}) {
  return (
    <div className="rounded-lg border border-[#DFDFD8] bg-white p-4">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-[#52524E]">{label}</span>
        {icon}
      </div>
      <p className="font-mono-data mt-2 text-2xl font-bold tracking-tight text-[#141414]">
        {value}
      </p>
      <p className="font-mono-data mt-1 text-[11px] text-[#787872]">{sub}</p>
    </div>
  );
}
