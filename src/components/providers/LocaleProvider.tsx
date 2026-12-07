"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { getDictionary, normalizeLocale, type AppLocale, type UiDictionary } from "@/lib/i18n";

const STORAGE_KEY = "signoff_ui_locale";

interface LocaleContextValue {
  locale: AppLocale;
  dict: UiDictionary;
  setLocale: (next: AppLocale) => void;
}

const LocaleContext = createContext<LocaleContextValue>({
  locale: "id",
  dict: getDictionary("id"),
  setLocale: () => {},
});

export function useLocale() {
  return useContext(LocaleContext);
}

export function LocaleProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<AppLocale>("id");

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === "id" || saved === "en") {
        setLocaleState(saved);
      }
    } catch {
      // Ignore storage access failures
    }
  }, []);

  const setLocale = useCallback((next: AppLocale) => {
    const clean = normalizeLocale(next);
    setLocaleState(clean);
    try {
      window.localStorage.setItem(STORAGE_KEY, clean);
    } catch {
      // Ignore storage failures
    }
  }, []);

  return (
    <LocaleContext.Provider value={{ locale, dict: getDictionary(locale), setLocale }}>
      {children}
    </LocaleContext.Provider>
  );
}
