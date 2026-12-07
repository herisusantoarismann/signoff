import type { Metadata, MetadataRoute } from "next";

export const SITE_NAME = "SignOff";
export const SITE_TAGLINE = "Visual Review & Revision Control Built for Clean Client Sign-Off";
export const SITE_TITLE_DEFAULT = "SignOff — Review Desain & ACC Klien Tanpa Drama";
export const SITE_TITLE_TEMPLATE = "%s — SignOff";
export const SITE_DESCRIPTION =
  "Kirim satu link review ke klien lewat WhatsApp. Klien menandai titik revisi langsung di desain tanpa daftar akun, bandingkan v1 vs v2, dan kunci ACC final.";
export const SITE_LOCALE = "id_ID";
export const SITE_ALTERNATE_LOCALE = "en_US";
export const SITE_KEYWORDS = [
  "SignOff",
  "review desain",
  "client sign-off",
  "visual design review",
  "design approval tool",
  "feedback desain visual",
  "pin revisi desain",
  "before after desain",
  "persetujuan desain klien",
  "freelancer desain Indonesia",
  "design proofing without login",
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
  const enAlternate = canonical.includes("?") ? `${canonical}&lang=en` : `${canonical}?lang=en`;
  return {
    title,
    description,
    keywords,
    alternates: {
      canonical,
      languages: {
        id: canonical,
        en: enAlternate,
        "x-default": canonical,
      },
    },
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
      alternateLocale: [SITE_ALTERNATE_LOCALE],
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
  const routes: { path: string; changeFrequency: "weekly" | "yearly"; priority: number }[] = [
    { path: "/", changeFrequency: "weekly", priority: 1 },
    { path: "/demo", changeFrequency: "weekly", priority: 0.8 },
    { path: "/privasi", changeFrequency: "yearly", priority: 0.3 },
  ];
  return routes.map(({ path, changeFrequency, priority }) => {
    const url = canonicalUrl(path);
    return {
      url,
      lastModified: APP_BUILD_DATE,
      changeFrequency,
      priority,
      alternates: {
        languages: {
          id: url,
          en: `${url}?lang=en`,
        },
      },
    };
  });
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
        alternateName: SITE_TAGLINE,
        description: SITE_DESCRIPTION,
        inLanguage: ["id", "en"],
      },
      {
        "@type": "SoftwareApplication",
        "@id": `${homeUrl}#app`,
        name: SITE_NAME,
        alternateName: SITE_TAGLINE,
        url: homeUrl,
        applicationCategory: "DesignApplication",
        operatingSystem: "Web",
        inLanguage: ["id", "en"],
        description: SITE_DESCRIPTION,
        featureList: [
          "Pin feedback langsung di atas desain tanpa login klien / Zero-login client pin annotations",
          "Pembandingan versi v1 vs v2 dengan slider before-after / Visual version diff & before-after slider",
          "Persetujuan ACC klien tercatat dan mengunci versi final / Auditable client sign-off & version lock",
          "Revision quota, paid Change Orders & PDF Sign-Off Certificate",
        ],
        offers: [
          {
            "@type": "Offer",
            price: "0",
            priceCurrency: "IDR",
          },
          {
            "@type": "Offer",
            price: "0",
            priceCurrency: "USD",
          },
        ],
        potentialAction: {
          "@type": "ViewAction",
          target: demoUrl,
          name: "Try Interactive SignOff Demo / Coba Demo Interaktif SignOff",
        },
      },
    ],
  };
}
