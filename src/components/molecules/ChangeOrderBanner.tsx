"use client";

import React, { useState } from "react";
import { Check, ChevronDown, ChevronUp, FileText, X } from "lucide-react";
import { formatIdr } from "@/lib/future/contract-quota";
import { formatRelativeTime } from "@/lib/utils/dates";
import type { ActorRole, ChangeOrderRecord } from "@/lib/domain/types";

interface ChangeOrderBannerProps {
  changeOrders: ChangeOrderRecord[];
  actorRole: ActorRole;
  isArchived: boolean;
  onRespond?: (changeOrderId: string, decision: "accepted" | "declined") => Promise<void> | void;
}

/**
 * Displays pending Change Orders for client approval and an expandable Digital Addendum ledger.
 */
export function ChangeOrderBanner({
  changeOrders,
  actorRole,
  isArchived,
  onRespond,
}: ChangeOrderBannerProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);

  if (changeOrders.length === 0) return null;

  const proposed = changeOrders.filter((c) => c.status === "proposed");
  const decided = changeOrders.filter((c) => c.status !== "proposed");
  const acceptedCount = decided.filter((c) => c.status === "accepted").length;

  async function respond(orderId: string, decision: "accepted" | "declined") {
    if (!onRespond || busyId) return;
    setBusyId(orderId);
    try {
      await onRespond(orderId, decision);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section
      aria-label="Change Order dan Addendum Kontrak"
      data-testid="change-order-banner"
      className="border-b border-slate-800 bg-[#0F172A] px-3 py-2 text-xs text-slate-200 sm:px-4"
    >
      <div className="space-y-2">
        {proposed.map((co) => (
          <div
            key={co.id}
            data-testid={`change-order-item-${co.id}`}
            className="flex flex-wrap items-center justify-between gap-2 rounded border border-amber-500/35 bg-amber-950/35 px-3 py-2"
          >
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-200 uppercase">
                  {co.kind === "extra_round"
                    ? `+${Math.max(1, co.extra_rounds)} Putaran Revisi`
                    : "Out of Scope"}
                </span>
                <strong className="text-white">{co.title}</strong>
                <span className="font-mono-data font-bold text-amber-200">
                  +{formatIdr(co.amount_idr)}
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-slate-300">
                Diajukan oleh {co.proposed_by_name}
                {actorRole === "owner" ? " · Menunggu persetujuan klien" : ""}
              </p>
            </div>

            {actorRole === "client" && !isArchived && onRespond && (
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  disabled={busyId === co.id}
                  onClick={() => void respond(co.id, "declined")}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded border border-slate-600 bg-slate-900 px-2.5 text-xs font-semibold text-slate-200 hover:border-slate-400 disabled:opacity-45"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Tolak</span>
                </button>
                <button
                  type="button"
                  disabled={busyId === co.id}
                  onClick={() => void respond(co.id, "accepted")}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded bg-[#F3F3EF] px-3 text-xs font-bold text-[#141414] hover:bg-white disabled:opacity-45"
                >
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{busyId === co.id ? "Memproses..." : "Setujui Biaya Tambahan"}</span>
                </button>
              </div>
            )}
          </div>
        ))}

        {decided.length > 0 && (
          <div>
            <button
              type="button"
              onClick={() => setShowHistory((v) => !v)}
              className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-300 hover:text-white"
            >
              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                Addendum Kontrak ({acceptedCount} disetujui
                {decided.length > acceptedCount
                  ? `, ${decided.length - acceptedCount} ditolak`
                  : ""}
                )
              </span>
              {showHistory ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>

            {showHistory && (
              <div className="mt-1.5 space-y-1 border-l border-slate-700 pl-3">
                {decided.map((co) => (
                  <div
                    key={co.id}
                    className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300"
                  >
                    <span>
                      <span
                        className={`mr-1.5 font-semibold ${
                          co.status === "accepted" ? "text-[#10B981]" : "text-slate-400"
                        }`}
                      >
                        {co.status === "accepted" ? "Disetujui" : "Ditolak"}
                      </span>
                      <span>{co.title}</span>
                      <span className="font-mono-data ml-1.5 font-semibold text-white">
                        ({formatIdr(co.amount_idr)})
                      </span>
                    </span>
                    <span className="text-slate-400">
                      {co.accepted_by_name ? `${co.accepted_by_name} · ` : ""}
                      {formatRelativeTime(co.accepted_at ?? co.declined_at ?? co.created_at)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
