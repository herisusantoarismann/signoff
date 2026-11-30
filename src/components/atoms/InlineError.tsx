import React from "react";
import { AlertCircle } from "lucide-react";

/**
 * Error message in ink with an icon. Colour is reserved for pin status
 * (docs/BRANDING.md §4), so errors are marked by the icon and wording, never red.
 */
export function InlineError({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      role="alert"
      className={`flex items-start gap-2 rounded border border-[#141414]/30 bg-[#F3F3EF] px-3 py-2 text-xs font-medium text-[#141414] ${className}`}
    >
      <AlertCircle className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}
