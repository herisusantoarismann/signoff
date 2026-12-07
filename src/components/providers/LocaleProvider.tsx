"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import {
  LOCALE_COOKIE_NAME,
  LOCALE_STORAGE_KEY,
  detectInitialClientLocale,
  getDictionary,
  normalizeLocale,
  parseLocaleCandidate,
  type AppLocale,
  type UiDictionary,
} from "@/lib/i18n";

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

function writeLocaleCookie(locale: AppLocale) {
  if (typeof document === "undefined") return;
  try {
    document.cookie = `${LOCALE_COOKIE_NAME}=${locale}; Path=/; Max-Age=31536000; SameSite=Lax`;
  } catch {
    // Ignore cookie write failures
  }
}

export function LocaleProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<AppLocale>("id");

  useEffect(() => {
    const detected = detectInitialClientLocale();
    setLocaleState(detected);

    function onStorage(e: StorageEvent) {
      if (e.key !== LOCALE_STORAGE_KEY) return;
      const next = parseLocaleCandidate(e.newValue);
      if (next) {
        setLocaleState(next);
        writeLocaleCookie(next);
      }
    }

    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.lang = locale;
    }
  }, [locale]);

  const setLocale = useCallback((next: AppLocale) => {
    const clean = normalizeLocale(next);
    setLocaleState(clean);
    try {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, clean);
    } catch {
      // Ignore storage failures
    }
    writeLocaleCookie(clean);
  }, []);

  return (
    <LocaleContext.Provider value={{ locale, dict: getDictionary(locale), setLocale }}>
      {children}
    </LocaleContext.Provider>
  );
}
