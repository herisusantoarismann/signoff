import type { AppLocale } from "@/lib/i18n/types";

export const LOCALE_STORAGE_KEY = "signoff_ui_locale";
export const LOCALE_COOKIE_NAME = "signoff_locale";
export const GEO_LOCALE_COOKIE_NAME = "signoff_geo_locale";

const INDONESIAN_TIMEZONES = new Set([
  "Asia/Jakarta",
  "Asia/Pontianak",
  "Asia/Makassar",
  "Asia/Jayapura",
]);

/**
 * Parses a single language/locale tag into an AppLocale, or null if unrecognized.
 * Handles legacy ISO 639-1 code `in` (used by older browsers/JVMs for Indonesian).
 */
export function parseLocaleCandidate(raw: unknown): AppLocale | null {
  if (typeof raw !== "string") return null;
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned) return null;
  const primary = cleaned.split(/[-_]/)[0];
  if (primary === "id" || primary === "in") return "id";
  if (primary === "en") return "en";
  return null;
}

/**
 * Parses an HTTP `Accept-Language` header respecting quality weights (`q=`).
 * Returns `"id"` if Indonesian is preferred, `"en"` if another supported/foreign language is preferred, or `null` if absent.
 */
export function parseAcceptLanguage(header: string | null | undefined): AppLocale | null {
  if (typeof header !== "string" || !header.trim()) return null;

  const weighted = header
    .split(",")
    .map((entry, idx) => {
      const [tagPart, ...params] = entry.trim().split(";");
      const tag = tagPart?.trim().toLowerCase() ?? "";
      let q = 1;
      for (const p of params) {
        const match = /^q\s*=\s*([0-9.]+)$/i.exec(p.trim());
        if (match) {
          const parsed = Number.parseFloat(match[1]);
          if (Number.isFinite(parsed)) q = parsed;
        }
      }
      return { tag, q, idx };
    })
    .filter((item) => item.tag && item.tag !== "*" && item.q > 0)
    .sort((a, b) => (b.q !== a.q ? b.q - a.q : a.idx - b.idx));

  if (weighted.length === 0) return null;

  const topTag = weighted[0].tag;
  const parsedTop = parseLocaleCandidate(topTag);
  if (parsedTop) return parsedTop;

  // Non-ID, non-EN primary browser language (e.g. `ja-JP`, `fr-FR`) defaults internationally to English.
  return "en";
}

/**
 * Hybrid Geo-IP + Accept-Language detector for Edge/server requests.
 * Country header (`x-vercel-ip-country` / `cf-ipcountry`) prevents `en-US` OS/browser defaults in Indonesia
 * from wrongly switching Indonesian users to English, while still respecting overseas Indonesian browsers.
 */
export function detectLocaleFromHeaders(headers: { get(name: string): string | null }): {
  locale: AppLocale;
  hasGeoSignal: boolean;
} {
  const rawCountry = headers.get("x-vercel-ip-country") ?? headers.get("cf-ipcountry") ?? "";
  const country = rawCountry.trim().toUpperCase();
  const hasGeoSignal = /^[A-Z]{2}$/.test(country) && country !== "XX" && country !== "T1";
  const langPref = parseAcceptLanguage(headers.get("accept-language"));

  if (hasGeoSignal) {
    if (country === "ID") {
      return { locale: "id", hasGeoSignal: true };
    }
    return { locale: langPref === "id" ? "id" : "en", hasGeoSignal: true };
  }

  return { locale: langPref ?? "id", hasGeoSignal: false };
}

export function isIndonesianTimeZone(timeZone: unknown): boolean {
  return typeof timeZone === "string" && INDONESIAN_TIMEZONES.has(timeZone.trim());
}

function isRegionalNonIdTimeZone(timeZone: unknown): boolean {
  if (typeof timeZone !== "string") return false;
  const tz = timeZone.trim();
  if (!tz || !tz.includes("/") || tz.startsWith("Etc/")) return false;
  return !INDONESIAN_TIMEZONES.has(tz);
}

export function readCookieValue(
  cookieHeader: string | null | undefined,
  name: string
): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim();
    if (key === name) {
      const raw = part.slice(eq + 1).trim();
      try {
        return decodeURIComponent(raw);
      } catch {
        return raw;
      }
    }
  }
  return null;
}

export interface ClientLocaleDetectOptions {
  search?: string;
  storageGet?: (key: string) => string | null;
  cookie?: string;
  navigatorLanguages?: readonly string[];
  navigatorLanguage?: string;
  timeZone?: string;
}

/**
 * Layered client-side locale resolution:
 * 1. Explicit URL param override (`?lang=` / `?locale=`)
 * 2. Explicit user choice persisted in `localStorage` or `signoff_locale` cookie
 * 3. Edge Geo-IP hint cookie (`signoff_geo_locale`, written by Edge middleware)
 * 4. Zero-server fallback: Indonesian timezone (`Asia/Jakarta`, etc.) -> `"id"`, else `navigator.languages`
 * 5. Default `"id"`
 */
export function detectInitialClientLocale(options?: ClientLocaleDetectOptions): AppLocale {
  const isBrowser = typeof window !== "undefined";

  const search = options?.search ?? (isBrowser ? window.location.search : "");
  if (search) {
    const params = new URLSearchParams(search);
    const paramLocale = parseLocaleCandidate(params.get("lang") ?? params.get("locale"));
    if (paramLocale) return paramLocale;
  }

  let savedStorage: string | null = null;
  try {
    savedStorage = options?.storageGet
      ? options.storageGet(LOCALE_STORAGE_KEY)
      : isBrowser
        ? window.localStorage.getItem(LOCALE_STORAGE_KEY)
        : null;
  } catch {
    savedStorage = null;
  }
  const explicitFromStorage = parseLocaleCandidate(savedStorage);
  if (explicitFromStorage) return explicitFromStorage;

  const cookieStr = options?.cookie ?? (typeof document !== "undefined" ? document.cookie : "");
  const explicitFromCookie = parseLocaleCandidate(readCookieValue(cookieStr, LOCALE_COOKIE_NAME));
  if (explicitFromCookie) return explicitFromCookie;

  const geoHint = parseLocaleCandidate(readCookieValue(cookieStr, GEO_LOCALE_COOKIE_NAME));
  if (geoHint) return geoHint;

  let tz = options?.timeZone;
  if (tz === undefined && typeof Intl !== "undefined") {
    try {
      tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    } catch {
      tz = undefined;
    }
  }
  if (isIndonesianTimeZone(tz)) {
    return "id";
  }

  const langs =
    options?.navigatorLanguages ??
    (typeof navigator !== "undefined" ? navigator.languages : undefined);
  const primaryNavLang =
    options?.navigatorLanguage ??
    (typeof navigator !== "undefined" ? navigator.language : undefined);

  const candidates = langs && langs.length > 0 ? langs : primaryNavLang ? [primaryNavLang] : [];
  const firstValid = candidates.find((c) => typeof c === "string" && c.trim().length > 0);
  const parsedNav = firstValid ? parseLocaleCandidate(firstValid) : null;

  // Indonesian browser setting always gets "id" (even before timezone heuristic)
  if (parsedNav === "id") {
    return "id";
  }

  // Only infer "en" from a non-ID navigator language when a concrete non-Indonesian regional
  // timezone confirms the visitor is outside Indonesia (prevents headless/CI `UTC` + `en-US` traps
  // while still auto-detecting real overseas visitors running locally without CDN Geo-IP headers).
  if (isRegionalNonIdTimeZone(tz) && firstValid) {
    return parsedNav ?? "en";
  }

  return "id";
}
