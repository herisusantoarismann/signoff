import { EN_DICTIONARY } from "@/lib/i18n/en";
import { ID_DICTIONARY } from "@/lib/i18n/id";
import { normalizeLocale, type AppLocale, type UiDictionary } from "@/lib/i18n/types";

export { normalizeLocale, type AppLocale, type UiDictionary };
export {
  LOCALE_STORAGE_KEY,
  LOCALE_COOKIE_NAME,
  GEO_LOCALE_COOKIE_NAME,
  parseLocaleCandidate,
  parseAcceptLanguage,
  detectLocaleFromHeaders,
  isIndonesianTimeZone,
  readCookieValue,
  detectInitialClientLocale,
  type ClientLocaleDetectOptions,
} from "@/lib/i18n/detect";

export function getDictionary(locale: unknown): UiDictionary {
  return normalizeLocale(locale) === "en" ? EN_DICTIONARY : ID_DICTIONARY;
}

/**
 * Resolves a localized API error string using its stable machine `code`, falling back to `fallback`.
 */
export function localizeApiError(
  code: unknown,
  fallback: string,
  locale: AppLocale = "id"
): string {
  if (typeof code === "string" && code) {
    const dict = getDictionary(locale);
    if (dict.errorCodes[code]) {
      return dict.errorCodes[code];
    }
  }
  return fallback;
}
