# ADR 0009: Private Pages Stay Crawlable but Always `noindex`

**Status:** Accepted

## Context

Blocking private routes (`/r/`, `/dashboard`, `/projects/`, `/settings`, `/login`, `/reset-password`) in `robots.txt` (`Disallow`) while also putting `<meta name="robots" content="noindex">` on those pages is counterproductive: a crawler forbidden by `robots.txt` never fetches the HTML and therefore never reads `noindex`. As a result, a review link (`/r/<token>`) shared publicly on a forum or social post can still appear in Google search results as a bare un-crawled URL with anchor-text snippets.

## Decision

1. `robots.txt` ([buildRobotsRules()](../../src/lib/seo/site.ts)) disallows only non-HTML endpoints: `/api/` and `/auth/`.
2. All private and authenticated routes send two explicit indexing opt-outs:
   - `robots: { index: false, follow: false }` via Next.js layout metadata;
   - `X-Robots-Tag: noindex, nofollow` response headers configured in [next.config.ts](../../next.config.ts) (also applied to `/api/*` and `/auth/*`).
3. Indexable public routes (`/`, `/demo`, `/privasi`) use `buildPublicPageMetadata()` (canonical + bilingual `hreflang` + OpenGraph) and register in `sitemap.xml`.

## Consequences

- **Positive:** Even if a guest link leaks publicly, search engines fetch it, obey `noindex`, and omit it from search results, while public landing/demo pages have clean canonical signals.
- **Security:** Crawlers reaching `/r/<token>` only observe the guest gate (project title + optional studio name). All review frames, pins, comments, and approvals remain protected behind HMAC guest cookies and optional passcodes ([ADR 0001](0001-zero-login-guest-hmac-cookies-and-read-only-owner-rls.md)).
- **Guardrail:** Never add private UI routes to `robots.txt` `disallow`. Any new private route must be added to the `X-Robots-Tag` rules in `next.config.ts` (enforced by `src/__tests__/seo-config.test.ts`).
