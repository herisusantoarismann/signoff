"use client";

import React from "react";
import type { AppLocale } from "@/lib/i18n/types";

interface LocaleToggleProps {
  locale: AppLocale;
  onChange: (next: AppLocale) => void;
  variant?: "light" | "dark";
  className?: string;
}

/**
 * Compact bilingual ID | EN switcher atom.
 */
export function LocaleToggle({
  locale,
  onChange,
  variant = "light",
  className = "",
}: LocaleToggleProps) {
  const wrapClasses =
    variant === "dark"
      ? "border-slate-700 bg-slate-900 text-slate-300"
      : "border-[#DFDFD8] bg-[#FAFAF8] text-[#52524E]";
  const activeClasses =
    variant === "dark" ? "bg-[#F3F3EF] text-[#141414]" : "bg-[#141414] text-[#F3F3EF]";

  return (
    <div
      role="group"
      aria-label="Bahasa antarmuka"
      className={`font-mono-data inline-flex items-center rounded border p-0.5 text-[11px] font-bold ${wrapClasses} ${className}`}
    >
      <button
        type="button"
        aria-pressed={locale === "id"}
        onClick={() => onChange("id")}
        className={`rounded px-1.5 py-0.5 transition ${
          locale === "id" ? activeClasses : "hover:opacity-80"
        }`}
      >
        ID
      </button>
      <button
        type="button"
        aria-pressed={locale === "en"}
        onClick={() => onChange("en")}
        className={`rounded px-1.5 py-0.5 transition ${
          locale === "en" ? activeClasses : "hover:opacity-80"
        }`}
      >
        EN
      </button>
    </div>
  );
}
