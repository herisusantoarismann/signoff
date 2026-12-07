"use client";

import React from "react";
import { Check, MessageSquare } from "lucide-react";
import { ScopeBadge } from "@/components/atoms/ScopeBadge";
import { UpvoteButton } from "@/components/atoms/UpvoteButton";
import { getDictionary, type AppLocale } from "@/lib/i18n";
import type { ActorRole, DesignFrameRecord, PinRecord, PinStatus } from "@/lib/domain/types";

interface KanbanBoardProps {
  pins: PinRecord[];
  frames: DesignFrameRecord[];
  actorRole: ActorRole;
  locked: boolean;
  locale?: AppLocale;
  onSelectPinInCanvas: (frameId: string, pinId: string) => void;
  onChangePinStatus: (pinId: string, status: PinStatus) => Promise<void> | void;
  onTogglePinVote?: (pinId: string) => Promise<void> | void;
}

const COLUMNS: { status: PinStatus; dot: string }[] = [
  { status: "open", dot: "bg-[#F43F5E]" },
  { status: "in_progress", dot: "bg-[#3B82F6]" },
  { status: "resolved", dot: "bg-[#10B981]" },
];

/**
 * 3-column Kanban revision board directly over existing version pins (zero new tables).
 */
export function KanbanBoard({
  pins,
  frames,
  actorRole,
  locked,
  locale = "id",
  onSelectPinInCanvas,
  onChangePinStatus,
  onTogglePinVote,
}: KanbanBoardProps) {
  const dict = getDictionary(locale);
  const frameTitleMap = new Map(frames.map((f) => [f.id, f.title]));

  return (
    <div data-testid="kanban-board" className="canvas-grid-bg flex-1 overflow-auto p-3 sm:p-5">
      <div className="mx-auto grid max-w-6xl grid-cols-1 gap-4 md:grid-cols-3">
        {COLUMNS.map((col) => {
          const items = pins.filter((p) => p.status === col.status);
          return (
            <section
              key={col.status}
              aria-label={dict.pinStatus[col.status]}
              className="flex min-h-[260px] flex-col rounded-lg border border-slate-700 bg-[#131C2E]/95 p-3 text-[#F8FAFC]"
            >
              <header className="mb-3 flex items-center justify-between border-b border-slate-800 pb-2">
                <span className="inline-flex items-center gap-2 text-xs font-bold">
                  <span className={`h-2 w-2 rounded-full ${col.dot}`} aria-hidden="true" />
                  <span>{dict.pinStatus[col.status]}</span>
                </span>
                <span className="font-mono-data rounded bg-slate-800 px-1.5 py-0.5 text-[11px] font-semibold text-slate-300">
                  {items.length}
                </span>
              </header>

              {items.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-400">
                  {dict.workspace.noPinsKanban}
                </p>
              ) : (
                <div className="space-y-2.5">
                  {items.map((pin) => {
                    const isDraft = pin.submitted_at === null;
                    const firstBody = pin.comments.find((c) => !c.deleted_at)?.body ?? "—";
                    const replyCount = Math.max(
                      0,
                      pin.comments.filter((c) => !c.deleted_at).length - 1
                    );

                    return (
                      <article
                        key={pin.id}
                        onClick={() => onSelectPinInCanvas(pin.frame_id, pin.id)}
                        className="cursor-pointer rounded-md border border-[#DFDFD8] bg-white p-3 text-[#141414] shadow-sm transition hover:border-[#141414]"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono-data text-xs font-bold">
                              #{pin.pin_number}
                            </span>
                            {isDraft && (
                              <span className="rounded border border-dashed border-[#787872] bg-[#F3F3EF] px-1.5 py-0.5 text-[10px] font-semibold">
                                Draft
                              </span>
                            )}
                            <span className="rounded border border-[#DFDFD8] bg-[#F3F3EF] px-1.5 py-0.5 text-[10px] text-[#52524E]">
                              {dict.pinCategory[pin.category]}
                            </span>
                            <ScopeBadge scopeStatus={pin.scope_status} />
                          </div>

                          {!isDraft && onTogglePinVote && (
                            <UpvoteButton
                              count={pin.vote_count ?? 0}
                              voted={Boolean(pin.viewer_has_voted)}
                              disabled={locked}
                              onClick={(e) => {
                                e.stopPropagation();
                                void onTogglePinVote(pin.id);
                              }}
                            />
                          )}
                        </div>

                        <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-[#141414]">
                          {firstBody}
                        </p>

                        {pin.client_verified_at && (
                          <p className="mt-1.5 inline-flex items-center gap-1 rounded bg-[#10B981]/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">
                            <Check className="h-3 w-3" aria-hidden="true" />
                            <span>{dict.workspace.fixVerifiedLabel}</span>
                          </p>
                        )}

                        <div className="mt-2.5 flex items-center justify-between border-t border-[#DFDFD8] pt-2 text-[11px] text-[#52524E]">
                          <span className="truncate">
                            {frameTitleMap.get(pin.frame_id) ?? "Frame"}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <MessageSquare className="h-3 w-3" aria-hidden="true" />
                            <span>{replyCount}</span>
                          </span>
                        </div>

                        {actorRole === "owner" && !locked && !isDraft && (
                          <div
                            className="mt-2 flex flex-wrap gap-1"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {COLUMNS.filter((c) => c.status !== pin.status).map((target) => (
                              <button
                                key={target.status}
                                type="button"
                                onClick={() => void onChangePinStatus(pin.id, target.status)}
                                className="rounded border border-[#C9C9C0] bg-[#FAFAF8] px-2 py-0.5 text-[10px] font-semibold hover:border-[#141414]"
                              >
                                → {dict.pinStatus[target.status]}
                              </button>
                            ))}
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
