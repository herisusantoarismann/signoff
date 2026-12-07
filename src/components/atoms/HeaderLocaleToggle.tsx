"use client";

import React from "react";
import { LocaleToggle } from "@/components/atoms/LocaleToggle";
import { useLocale } from "@/components/providers/LocaleProvider";

/**
 * Self-contained client island bridging LocaleProvider cleanly into static Server Component headers.
 */
export function HeaderLocaleToggle({ variant = "light" }: { variant?: "light" | "dark" }) {
  const { locale, setLocale } = useLocale();
  return <LocaleToggle locale={locale} onChange={setLocale} variant={variant} />;
}
