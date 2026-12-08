"use client";

import React, { useState } from "react";
import { Award, CheckCircle2, Eye, ThumbsUp } from "lucide-react";
import type {
  ActorRole,
  ConceptVoteSummary,
  DesignFrameRecord,
  DesignVersionRecord,
} from "@/lib/domain/types";
import type { AppLocale } from "@/lib/i18n";

interface ConceptVoteBoardProps {
  version: DesignVersionRecord;
  frames: DesignFrameRecord[];
  conceptVotes?: ConceptVoteSummary[];
  actorRole: ActorRole;
  locked: boolean;
  locale?: AppLocale;
  onVoteConcept: (versionId: string, frameId: string) => Promise<void> | void;
  onSelectWinner?: (versionId: string, frameId: string) => Promise<void> | void;
  onInspectFrame: (frameId: string) => void;
}

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

export function ConceptVoteBoard({
  version,
  frames,
  conceptVotes = [],
  actorRole,
  locked,
  locale = "id",
  onVoteConcept,
  onSelectWinner,
  onInspectFrame,
}: ConceptVoteBoardProps) {
  const [busyFrameId, setBusyFrameId] = useState<string | null>(null);
  const isEn = locale === "en";

  const voteByFrame = new Map<string, ConceptVoteSummary>();
  let totalVotes = 0;
  for (const cv of conceptVotes) {
    voteByFrame.set(cv.frame_id, cv);
    totalVotes += cv.count;
  }

  async function handleVote(frameId: string) {
    if (locked || busyFrameId) return;
    setBusyFrameId(frameId);
    try {
      await onVoteConcept(version.id, frameId);
    } finally {
      setBusyFrameId(null);
    }
  }

  async function handleSelectWinner(frameId: string) {
    if (locked || busyFrameId || !onSelectWinner) return;
    setBusyFrameId(frameId);
    try {
      await onSelectWinner(version.id, frameId);
    } finally {
      setBusyFrameId(null);
    }
  }

  if (frames.length === 0) {
    return (
      <div className="flex flex-1 items-center justify-center bg-[#0F172A] p-8 text-sm text-slate-300">
        {isEn ? "No concepts uploaded in this version yet." : "Belum ada konsep di versi ini."}
      </div>
    );
  }

  return (
    <section
      aria-label={isEn ? "Concept A/B Vote Board" : "Voting Konsep A/B"}
      className="flex-1 overflow-y-auto bg-[#0F172A] p-4 text-slate-100 sm:p-6"
    >
      <div className="mx-auto max-w-6xl">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div>
            <h2 className="text-base font-bold text-[#F3F3EF]">
              {isEn ? "A/B Concept Vote" : "Voting Konsep A/B"} ·{" "}
              <span className="font-mono-data">{version.label}</span>
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              {isEn
                ? "Compare candidate directions side by side and vote for your preferred concept before starting revisions."
                : "Bandingkan kandidat konsep secara berdampingan lalu pilih arah terbaik sebelum masuk ronde revisi."}
            </p>
          </div>
          <span className="font-mono-data rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-300">
            {totalVotes} {isEn ? "votes" : "suara"}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {frames.map((frame, index) => {
            const summary = voteByFrame.get(frame.id);
            const count = summary?.count ?? 0;
            const voted = Boolean(summary?.viewer_voted);
            const isWinner = version.winning_frame_id === frame.id;
            const sharePct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
            const conceptLetter = LETTERS[index] ?? String(index + 1);
            const busy = busyFrameId === frame.id;

            return (
              <article
                key={frame.id}
                className={`flex flex-col overflow-hidden rounded-lg border bg-slate-900 transition ${
                  isWinner
                    ? "border-[#10B981] ring-1 ring-[#10B981]/50"
                    : voted
                      ? "border-[#F3F3EF]"
                      : "border-slate-800"
                }`}
              >
                <div className="flex items-center justify-between border-b border-slate-800 px-3 py-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="font-mono-data shrink-0 rounded bg-slate-800 px-1.5 py-0.5 text-[11px] font-bold text-[#F3F3EF]">
                      {isEn ? `Concept ${conceptLetter}` : `Konsep ${conceptLetter}`}
                    </span>
                    <span className="truncate text-xs font-semibold text-slate-100">
                      {frame.title}
                    </span>
                  </div>
                  {isWinner && (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded bg-[#10B981]/15 px-2 py-0.5 text-[11px] font-bold text-[#10B981]">
                      <Award className="h-3 w-3" aria-hidden="true" />
                      {isEn ? "Winner" : "Pemenang"}
                    </span>
                  )}
                </div>

                <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-950">
                  <img
                    src={frame.signed_url || frame.thumb_url || frame.image_path}
                    alt={frame.title}
                    className="h-full w-full object-contain"
                  />
                </div>

                <div className="flex flex-1 flex-col justify-between gap-3 p-3">
                  <div>
                    <div className="mb-1 flex items-center justify-between text-xs">
                      <span className="font-mono-data font-semibold text-slate-200">
                        {count} {isEn ? "votes" : "suara"} ({sharePct}%)
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                      <div
                        className={`h-full transition-all ${
                          isWinner ? "bg-[#10B981]" : "bg-[#F3F3EF]"
                        }`}
                        style={{ width: `${sharePct}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={locked || busy}
                      aria-pressed={voted}
                      onClick={() => void handleVote(frame.id)}
                      className={`inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded px-3 text-xs font-bold transition disabled:opacity-45 ${
                        voted
                          ? "bg-[#F3F3EF] text-[#141414]"
                          : "border border-slate-700 bg-slate-800 text-slate-100 hover:border-slate-500"
                      }`}
                    >
                      {voted ? (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{isEn ? "Selected" : "Pilihanmu"}</span>
                        </>
                      ) : (
                        <>
                          <ThumbsUp className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{isEn ? "Vote Concept" : "Pilih Konsep"}</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => onInspectFrame(frame.id)}
                      className="inline-flex min-h-[38px] items-center justify-center gap-1 rounded border border-slate-700 bg-slate-900 px-2.5 text-xs font-semibold text-slate-300 hover:border-slate-500 hover:text-white"
                    >
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{isEn ? "Inspect" : "Detail & Pin"}</span>
                    </button>

                    {actorRole === "owner" && onSelectWinner && !isWinner && (
                      <button
                        type="button"
                        disabled={locked || busy}
                        onClick={() => void handleSelectWinner(frame.id)}
                        className="inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded border border-[#10B981]/40 bg-[#10B981]/10 px-3 text-xs font-semibold text-[#10B981] hover:bg-[#10B981]/20 disabled:opacity-45"
                      >
                        <Award className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{isEn ? "Set as Winner" : "Tetapkan Pemenang"}</span>
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
