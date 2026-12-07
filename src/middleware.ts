import { type NextRequest, NextResponse } from "next/server";
import {
  GEO_LOCALE_COOKIE_NAME,
  LOCALE_COOKIE_NAME,
  detectLocaleFromHeaders,
  parseLocaleCandidate,
} from "@/lib/i18n/detect";

/**
 * Sets a lightweight, non-HTTPOnly `signoff_geo_locale` hint cookie at the CDN edge
 * when Geo-IP country headers (`x-vercel-ip-country` / `cf-ipcountry`) are present
 * and the user has not explicitly chosen a language (`signoff_locale`).
 * Keeps all App Router page shells static (`○`) per ADR 0008.
 */
export function middleware(req: NextRequest) {
  const explicitLocale = parseLocaleCandidate(req.cookies.get(LOCALE_COOKIE_NAME)?.value);
  if (explicitLocale) {
    return NextResponse.next();
  }

  const { locale, hasGeoSignal } = detectLocaleFromHeaders(req.headers);
  if (!hasGeoSignal) {
    return NextResponse.next();
  }

  const currentGeoHint = parseLocaleCandidate(req.cookies.get(GEO_LOCALE_COOKIE_NAME)?.value);
  if (currentGeoHint === locale) {
    return NextResponse.next();
  }

  const res = NextResponse.next();
  res.cookies.set(GEO_LOCALE_COOKIE_NAME, locale, {
    path: "/",
    maxAge: 60 * 60 * 24,
    sameSite: "lax",
    httpOnly: false,
  });
  return res;
}

export const config = {
  matcher: [
    "/((?!api|_next/static|_next/image|favicon.ico|brand|robots.txt|sitemap.xml|.*\\..*).*)",
  ],
};
