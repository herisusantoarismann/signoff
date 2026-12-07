"use client";

import React from "react";
import { ThumbsUp } from "lucide-react";

interface UpvoteButtonProps {
  count: number;
  voted: boolean;
  disabled?: boolean;
  onClick: (e: React.MouseEvent) => void;
}

/**
 * Atomic +1 upvote toggle for pins so stakeholder teammates can signal priority cleanly.
 */
export function UpvoteButton({ count, voted, disabled = false, onClick }: UpvoteButtonProps) {
  return (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={voted}
      aria-label={`Vote pin (+1), saat ini ${count}`}
      onClick={onClick}
      className={`font-mono-data inline-flex min-h-[26px] items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] font-semibold transition disabled:opacity-45 ${
        voted
          ? "border-[#141414] bg-[#141414] text-[#F3F3EF]"
          : "border-[#DFDFD8] bg-white text-[#52524E] hover:border-[#141414] hover:text-[#141414]"
      }`}
    >
      <ThumbsUp className="h-3 w-3" aria-hidden="true" />
      <span>+{count}</span>
    </button>
  );
}
