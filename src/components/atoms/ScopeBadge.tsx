"use client";

import React from "react";
import type { PinScopeStatus } from "@/lib/domain/types";

interface ScopeBadgeProps {
  scopeStatus: PinScopeStatus;
  className?: string;
}

/**
 * Atomic scope badge marking pins flagged outside the included contract scope.
 */
export function ScopeBadge({ scopeStatus, className = "" }: ScopeBadgeProps) {
  if (scopeStatus !== "out_of_scope") return null;

  return (
    <span
      data-testid="out-of-scope-badge"
      className={`inline-flex items-center rounded border border-amber-400 bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-amber-900 uppercase ${className}`}
    >
      Out of Scope
    </span>
  );
}
