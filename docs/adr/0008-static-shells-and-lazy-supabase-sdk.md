# ADR 0008: Static Page Shells & Lazy-Loaded Supabase Browser SDK

**Status:** Accepted

## Context

Even after [ADR 0007](0007-static-landing-code-splitting-and-centralized-seo.md), `next build` originally marked `/privasi`, `/demo`, `/login`, `/dashboard`, and `/settings` as **dynamic** (`ƒ`). The culprit was [src/app/not-found.tsx](../../src/app/not-found.tsx) calling `cookies()` on the server to switch the "Go to Dashboard" CTA. In Next.js 15, the root 404 boundary wraps every route tree, forcing every route dynamic and bypassing CDN edge caching.

Similarly, eagerly importing the Supabase browser SDK (`@supabase/ssr` + `@supabase/supabase-js`, ~70 kB) bloated _First Load JS_ on both owner and guest review routes even though it is only needed for auth actions, uploads, or post-render Realtime subscriptions — critical since guest links open primarily on mobile over cellular links.

## Decision

1. **Zero Dynamic Server APIs in Shared Boundaries:** `not-found.tsx` and root `layout.tsx` remain 100% static without `cookies()` or `headers()`. UI auth indicators evaluate client-side in [NotFoundActions.tsx](../../src/components/molecules/NotFoundActions.tsx) via `hasSupabaseAuthCookie()` ([auth-cookie.ts](../../src/lib/supabase/auth-cookie.ts)), while Edge locale hints run cleanly in `src/middleware.ts` (`signoff_geo_locale` non-`HttpOnly` cookie) without making page shells dynamic. Protected endpoints always enforce full server verification.
2. **Always Lazy-Load the Supabase Browser SDK** via `loadBrowserSupabaseClient()` ([client-lazy.ts](../../src/lib/supabase/client-lazy.ts)) using dynamic `import()`:
   - Login: loaded only on form submission or when an auth session cookie exists.
   - Realtime ([use-review-realtime.ts](../../src/lib/supabase/use-review-realtime.ts)): subscribes after lazy SDK import, aborting cleanly if already unmounted.
   - Sign-out, settings, password reset, and uploads: loaded inside action handlers.

## Consequences

- **Positive:** `/`, `/privasi`, `/demo`, `/login`, `/dashboard`, `/analytics`, `/settings`, and `/reset-password` remain static (`○`), cutting ~70 kB from initial JS loads across key routes.
- **Trade-off:** Realtime attaches a few hundred milliseconds after initial paint, which is safe because initial state is fetched authoritatively via API and Broadcast serves purely as a refetch signal ([ADR 0002](0002-signal-only-realtime-broadcast-and-refetch.md)).
- **Guardrail:** Client code must never statically import `@/lib/supabase/client`, and shared Server Components (`layout.tsx`, `not-found.tsx`) must never call `cookies()`/`headers()`. Inspect `First Load JS` and `○`/`ƒ` markers in `npm run build` whenever adding routes.
