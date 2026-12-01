import type { Metadata, MetadataRoute } from "next";

export const SITE_NAME = "SignOff";
export const SITE_TAGLINE = "Visual Review & Revision Control Built for Clean Client Sign-Off";
export const SITE_TITLE_DEFAULT = "SignOff — Review Desain & ACC Klien Tanpa Drama";
export const SITE_TITLE_TEMPLATE = "%s — SignOff";
export const SITE_DESCRIPTION =
  "Kirim satu link review ke klien lewat WhatsApp. Klien menandai titik revisi langsung di desain tanpa daftar akun, bandingkan v1 vs v2, dan kunci ACC final.";
export const SITE_LOCALE = "id_ID";
export const SITE_KEYWORDS = [
  "SignOff",
  "review desain",
  "client sign-off",
  "feedback desain visual",
  "pin revisi desain",
  "before after desain",
  "persetujuan desain klien",
  "freelancer desain Indonesia",
];

export const APP_BUILD_DATE = new Date("2026-11-30T00:00:00.000Z");

export function getMetadataBaseUrl(): URL {
  const raw =
    process.env.NEXT_PUBLIC_APP_URL ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : process.env.VERCEL_URL
        ? `https://${process.env.VERCEL_URL}`
        : "http://localhost:3000");
  try {
    return new URL(raw);
  } catch {
    return new URL("http://localhost:3000");
  }
}

/**
 * Resolves any route path into an absolute canonical URL without trailing slashes (except root).
 */
export function canonicalUrl(pathname: string): string {
  const base = getMetadataBaseUrl();
  const normalized = pathname === "/" ? "/" : `/${pathname.replace(/^\/+|\/+$/g, "")}`;
  return new URL(normalized, base).toString();
}

export interface PublicPageMetadataInput {
  path: string;
  title?: string;
  description?: string;
  keywords?: string[];
  indexable?: boolean;
}

export function buildPublicPageMetadata({
  path,
  title = SITE_TITLE_DEFAULT,
  description = SITE_DESCRIPTION,
  keywords = SITE_KEYWORDS,
  indexable = true,
}: PublicPageMetadataInput): Metadata {
  const canonical = canonicalUrl(path);
  return {
    title,
    description,
    keywords,
    alternates: { canonical },
    robots: indexable
      ? {
          index: true,
          follow: true,
          googleBot: {
            index: true,
            follow: true,
            "max-image-preview": "large",
            "max-snippet": -1,
          },
        }
      : { index: false, follow: false },
    openGraph: {
      title,
      description,
      url: canonical,
      locale: SITE_LOCALE,
      type: "website",
      siteName: SITE_NAME,
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
    },
  };
}

export function buildNoIndexMetadata(title: string, description?: string): Metadata {
  return {
    title,
    ...(description ? { description } : {}),
    robots: { index: false, follow: false },
  };
}

export function buildSitemapEntries(): MetadataRoute.Sitemap {
  return [
    {
      url: canonicalUrl("/"),
      lastModified: APP_BUILD_DATE,
      changeFrequency: "weekly",
      priority: 1,
    },
    {
      url: canonicalUrl("/demo"),
      lastModified: APP_BUILD_DATE,
      changeFrequency: "weekly",
      priority: 0.8,
    },
    {
      url: canonicalUrl("/privasi"),
      lastModified: APP_BUILD_DATE,
      changeFrequency: "yearly",
      priority: 0.3,
    },
  ];
}

export function buildRobotsRules(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/"],
        // Only endpoints are blocked. Private pages (review links, dashboard, login…) stay
        // crawlable on purpose: they answer with noindex (meta + X-Robots-Tag), and a crawler
        // can only obey noindex on a page it is allowed to fetch. Blocking them here would let
        // a review link shared publicly show up in results as a bare URL.
        disallow: ["/api/", "/auth/"],
      },
    ],
    sitemap: canonicalUrl("/sitemap.xml"),
  };
}

export function buildLandingJsonLd() {
  const homeUrl = canonicalUrl("/");
  const demoUrl = canonicalUrl("/demo");
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "@id": `${homeUrl}#website`,
        url: homeUrl,
        name: SITE_NAME,
        description: SITE_DESCRIPTION,
        inLanguage: "id",
      },
      {
        "@type": "SoftwareApplication",
        "@id": `${homeUrl}#app`,
        name: SITE_NAME,
        url: homeUrl,
        applicationCategory: "DesignApplication",
        operatingSystem: "Web",
        inLanguage: "id",
        description: SITE_DESCRIPTION,
        featureList: [
          "Pin feedback langsung di atas desain tanpa login klien",
          "Pembandingan versi v1 vs v2 dengan slider before-after",
          "Persetujuan ACC klien tercatat dan mengunci versi final",
          "Ringkasan revisi dan bukti ACC siap tempel ke WhatsApp",
        ],
        offers: {
          "@type": "Offer",
          price: "0",
          priceCurrency: "IDR",
        },
        potentialAction: {
          "@type": "ViewAction",
          target: demoUrl,
          name: "Coba Demo Interaktif SignOff",
        },
      },
    ],
  };
}
