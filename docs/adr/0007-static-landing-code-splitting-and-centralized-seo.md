# ADR 0007: Static Landing Isolation, Dynamic Overlays & Centralized SEO

**Status:** Accepted

## Context

The landing route `/` and `/demo` serve as public entry points for prospective users and search engines, while `/r/[token]` is shared directly on WhatsApp for clients. Reading `cookies()` or calling `getAuthenticatedOwner()` inside the `/` Server Component would force Vercel to render `/` dynamically on every request, while eagerly importing `@supabase/supabase-js` on public pages adds ~70 kB of JavaScript to _First Load JS_. Meanwhile, heavy workspace overlays (`BeforeAfterSlider`, `VersionUploadModal`, `SharePanel`, `ApprovalDialog`) are unused until triggered.

## Decision

1. **Static Landing Page `/` (`force-static`, ~107–111 kB First Load JS):**
   - [src/app/page.tsx](../../src/app/page.tsx) exports `dynamic = "force-static"` with zero server cookie reads, delegating the login-state button to the lightweight [LandingAuthLink.tsx](../../src/components/atoms/LandingAuthLink.tsx) atom (checks `sb-*-auth-token` cookies in the browser without loading the Supabase SDK).
   - Hero imagery declares explicit `width`/`height` dimensions and `fetchPriority="high"` to prevent CLS and improve LCP.
2. **Dynamic Code-Splitting for Workspace Overlays (`next/dynamic`):**
   - Dialogs and comparison tools in [ReviewWorkspace.tsx](../../src/components/templates/ReviewWorkspace.tsx) and [src/app/projects/[id]/page.tsx](../../src/app/projects/%5Bid%5D/page.tsx) are lazy-loaded via `next/dynamic` (`ssr: false`) and mounted only when opened.
3. **Single Source of Truth for SEO (`src/lib/seo/`):**
   - Site identity, canonical URLs, bilingual `hreflang` alternates (`id`, `en`, `x-default`), public vs `noindex` helpers, `sitemap.xml`, `robots.txt`, and bilingual JSON-LD (`WebSite` + `SoftwareApplication` with `inLanguage: ["id", "en"]`) live in [src/lib/seo/site.ts](../../src/lib/seo/site.ts).
   - Client WhatsApp/OpenGraph link previews are generated in [src/app/r/[token]/layout.tsx](../../src/app/r/%5Btoken%5D/layout.tsx) via `buildReviewPageMetadata()` ([src/lib/seo/review-metadata.ts](../../src/lib/seo/review-metadata.ts)), exposing only project title, `studio_name`, and `project.locale` (`always noindex`, never leaking frames or passcode flags).
   - Static `1200×630` OG PNG cards build via [src/app/opengraph-image.tsx](../../src/app/opengraph-image.tsx) (plus per-project bilingual cards in [src/app/r/[token]/opengraph-image.tsx](../../src/app/r/%5Btoken%5D/opengraph-image.tsx)), and long `Cache-Control` headers for `/brand/*` and `/demo/*` live in [next.config.ts](../../next.config.ts).

## Consequences

- **Positive:** `/`, `/sitemap.xml`, `/robots.txt`, and `/opengraph-image` are CDN-cached with minimal latency, while initial workspace JS remains lean.
- **Requirement:** Any new indexable public route must be added to `buildSitemapEntries()` in [src/lib/seo/site.ts](../../src/lib/seo/site.ts). Private page indexing rules are governed by [ADR 0009](0009-crawlable-noindex-for-private-pages.md), and static shell isolation by [ADR 0008](0008-static-shells-and-lazy-supabase-sdk.md).
