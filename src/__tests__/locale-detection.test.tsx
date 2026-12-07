import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { NextRequest } from "next/server";
import {
  GEO_LOCALE_COOKIE_NAME,
  LOCALE_COOKIE_NAME,
  LOCALE_STORAGE_KEY,
  detectInitialClientLocale,
  detectLocaleFromHeaders,
  isIndonesianTimeZone,
  parseAcceptLanguage,
  parseLocaleCandidate,
  readCookieValue,
} from "@/lib/i18n/detect";
import { middleware } from "@/middleware";
import { LocaleProvider, useLocale } from "@/components/providers/LocaleProvider";
import { HeaderLocaleToggle } from "@/components/atoms/HeaderLocaleToggle";

function LocaleHarness() {
  const { locale, dict } = useLocale();
  return (
    <div>
      <span data-testid="locale-value">{locale}</span>
      <span data-testid="analytics-label">{dict.common.analytics}</span>
      <HeaderLocaleToggle />
    </div>
  );
}

function clearLocaleState() {
  window.localStorage.removeItem(LOCALE_STORAGE_KEY);
  document.cookie = `${LOCALE_COOKIE_NAME}=; Path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT`;
  document.cookie = `${GEO_LOCALE_COOKIE_NAME}=; Path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT`;
  document.documentElement.lang = "id";
}

describe("Smart locale detection, Edge middleware, and LocaleProvider", () => {
  beforeEach(() => {
    clearLocaleState();
  });

  afterEach(() => {
    clearLocaleState();
    vi.restoreAllMocks();
  });

  it("parses individual locale candidates including legacy Indonesian 'in' tag", () => {
    expect(parseLocaleCandidate("id")).toBe("id");
    expect(parseLocaleCandidate("id-ID")).toBe("id");
    expect(parseLocaleCandidate("in")).toBe("id");
    expect(parseLocaleCandidate("in-ID")).toBe("id");
    expect(parseLocaleCandidate("EN_us")).toBe("en");
    expect(parseLocaleCandidate("fr-FR")).toBeNull();
    expect(parseLocaleCandidate("")).toBeNull();
    expect(parseLocaleCandidate(null)).toBeNull();
  });

  it("parses Accept-Language respecting quality weights (q=)", () => {
    expect(parseAcceptLanguage("en-US,en;q=0.9,id;q=0.8")).toBe("en");
    expect(parseAcceptLanguage("en-US;q=0.7,id-ID;q=0.9")).toBe("id");
    expect(parseAcceptLanguage("ja-JP,ja;q=0.9")).toBe("en");
    expect(parseAcceptLanguage("*;q=0.5")).toBeNull();
    expect(parseAcceptLanguage("")).toBeNull();
  });

  it("prioritizes Geo-IP over generic en-US browser language in Indonesia while supporting Indonesian diaspora", () => {
    // Indonesian user with OS/Chrome set to English (en-US) -> stays Indonesian
    expect(
      detectLocaleFromHeaders(
        new Headers({ "x-vercel-ip-country": "ID", "accept-language": "en-US,en;q=0.9" })
      )
    ).toEqual({ locale: "id", hasGeoSignal: true });

    // Visitor from Singapore with English browser -> English
    expect(
      detectLocaleFromHeaders(
        new Headers({ "cf-ipcountry": "SG", "accept-language": "en-SG,en;q=0.9" })
      )
    ).toEqual({ locale: "en", hasGeoSignal: true });

    // Indonesian user traveling in Singapore with Indonesian browser -> Indonesian
    expect(
      detectLocaleFromHeaders(
        new Headers({ "x-vercel-ip-country": "SG", "accept-language": "id-ID,id;q=0.9" })
      )
    ).toEqual({ locale: "id", hasGeoSignal: true });

    // Unknown/Tor country codes fall back to Accept-Language without claiming Geo signal
    expect(
      detectLocaleFromHeaders(
        new Headers({ "cf-ipcountry": "XX", "accept-language": "en-US,en;q=0.9" })
      )
    ).toEqual({ locale: "en", hasGeoSignal: false });
  });

  it("resolves client locale in strict priority: query > explicit storage/cookie > geo cookie > timezone + navigator > default", () => {
    expect(isIndonesianTimeZone("Asia/Jakarta")).toBe(true);
    expect(isIndonesianTimeZone("Asia/Makassar")).toBe(true);
    expect(isIndonesianTimeZone("Asia/Singapore")).toBe(false);

    // 1. Query param wins over saved localStorage and geo cookie
    expect(
      detectInitialClientLocale({
        search: "?lang=en",
        storageGet: () => "id",
        cookie: `${LOCALE_COOKIE_NAME}=id; ${GEO_LOCALE_COOKIE_NAME}=id`,
        timeZone: "Asia/Jakarta",
      })
    ).toBe("en");

    // 2. Saved localStorage overrides geo cookie
    expect(
      detectInitialClientLocale({
        search: "",
        storageGet: () => "id",
        cookie: `${GEO_LOCALE_COOKIE_NAME}=en`,
        timeZone: "America/New_York",
      })
    ).toBe("id");

    // 3. Explicit cookie overrides geo cookie when localStorage unavailable
    expect(
      detectInitialClientLocale({
        search: "",
        storageGet: () => null,
        cookie: `${GEO_LOCALE_COOKIE_NAME}=en; ${LOCALE_COOKIE_NAME}=id`,
        timeZone: "America/New_York",
      })
    ).toBe("id");

    // 4. Geo cookie works on first visit before any localStorage exists
    expect(
      detectInitialClientLocale({
        search: "",
        storageGet: () => null,
        cookie: `${GEO_LOCALE_COOKIE_NAME}=en`,
        timeZone: "Asia/Jakarta",
      })
    ).toBe("en");

    // 5. Local Indonesian timezone overrides en-US device setting
    expect(
      detectInitialClientLocale({
        search: "",
        storageGet: () => null,
        cookie: "",
        timeZone: "Asia/Jakarta",
        navigatorLanguages: ["en-US", "en"],
      })
    ).toBe("id");

    // 6. Regional non-ID timezone + en-US -> English
    expect(
      detectInitialClientLocale({
        search: "",
        storageGet: () => null,
        cookie: "",
        timeZone: "Asia/Singapore",
        navigatorLanguages: ["en-US"],
      })
    ).toBe("en");

    // 7. Generic UTC (headless/CI container) + en-US -> safe default "id"
    expect(
      detectInitialClientLocale({
        search: "",
        storageGet: () => null,
        cookie: "",
        timeZone: "UTC",
        navigatorLanguages: ["en-US"],
      })
    ).toBe("id");

    expect(readCookieValue("a=1; signoff_locale=en%20", "signoff_locale")).toBe("en ");
  });

  it("Edge middleware sets non-HTTPOnly signoff_geo_locale hint unless explicit preference exists", () => {
    const reqEn = new NextRequest("https://signoff.id/login", {
      headers: { "x-vercel-ip-country": "US", "accept-language": "en-US" },
    });
    const resEn = middleware(reqEn);
    const cookieEn = resEn.cookies.get(GEO_LOCALE_COOKIE_NAME);
    expect(cookieEn?.value).toBe("en");
    expect(cookieEn?.httpOnly).toBe(false);

    // Explicit user override cookie prevents middleware from setting geo hint
    const reqExplicit = new NextRequest("https://signoff.id/login", {
      headers: {
        "x-vercel-ip-country": "US",
        cookie: `${LOCALE_COOKIE_NAME}=id`,
      },
    });
    const resExplicit = middleware(reqExplicit);
    expect(resExplicit.cookies.get(GEO_LOCALE_COOKIE_NAME)).toBeUndefined();

    // Without geo header, middleware is a no-op
    const reqNoGeo = new NextRequest("https://signoff.id/login", {
      headers: { "accept-language": "en-US" },
    });
    expect(middleware(reqNoGeo).cookies.get(GEO_LOCALE_COOKIE_NAME)).toBeUndefined();
  });

  it("LocaleProvider auto-detects from geo cookie, persists toggles to storage + cookie, syncs <html lang>, and syncs cross-tab", async () => {
    document.cookie = `${GEO_LOCALE_COOKIE_NAME}=en; Path=/`;

    await act(async () => {
      render(
        <LocaleProvider>
          <LocaleHarness />
        </LocaleProvider>
      );
    });

    expect(screen.getByTestId("locale-value")).toHaveTextContent("en");
    expect(screen.getByTestId("analytics-label")).toHaveTextContent("Analytics");
    expect(document.documentElement.lang).toBe("en");

    // Manual toggle writes both localStorage and explicit signoff_locale cookie
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "ID" }));
    });
    expect(screen.getByTestId("locale-value")).toHaveTextContent("id");
    expect(screen.getByTestId("analytics-label")).toHaveTextContent("Analitik");
    expect(window.localStorage.getItem(LOCALE_STORAGE_KEY)).toBe("id");
    expect(readCookieValue(document.cookie, LOCALE_COOKIE_NAME)).toBe("id");
    expect(document.documentElement.lang).toBe("id");

    // Cross-tab storage event updates active locale
    await act(async () => {
      window.dispatchEvent(
        new StorageEvent("storage", { key: LOCALE_STORAGE_KEY, newValue: "en" })
      );
    });
    expect(screen.getByTestId("locale-value")).toHaveTextContent("en");
    expect(document.documentElement.lang).toBe("en");
  });
});
