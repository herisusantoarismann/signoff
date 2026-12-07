# ADR 0002: Signal-Only Realtime Broadcast & Authoritative Refetch

**Status:** Accepted

## Context

Designers and clients expect to see new pins, comment replies, uploaded versions, and sign-off state updates in _real time_ within the same workspace. Supabase's built-in `postgres_changes` evaluates `SELECT` RLS per subscriber: because guest clients hold no Supabase Auth session (they use custom `HttpOnly` cookies, see ADR 0001) and anonymous table reads are blocked, `postgres_changes` would deliver zero updates to client browsers. Furthermore, any Broadcast channel keyed by `share_token` is transport-public to anyone holding the token and could technically be spoofed by a curious client.

## Decision

1. **Do not enable `supabase_realtime` table publications.**
2. **Use server-sent Supabase Realtime Broadcast & Presence** on topic `review:${shareToken}` (`src/lib/supabase/broadcast.ts`), emitted exclusively by Route Handlers **after** database writes commit.
3. **"Signal-Only, Never Trust Payload" model (`src/lib/supabase/use-review-realtime.ts`):** Clients treat every Broadcast message purely as a cache-invalidation signal. The hook debounces bursts over 400 ms and triggers `GET /api/review/[token]` to fetch authoritative state from the server (simultaneously refreshing signed image URLs and filtering out other guests' unsubmitted drafts).
4. **Automatic resync:** The hook also triggers refetch on channel reconnect, browser `online`, tab focus (`visibilitychange`), and a 50-minute safety timer before 1-hour Storage signed URLs expire.
5. **`/demo` parity:** The offline demo page uses `BroadcastChannel('signoff-demo')` + `localStorage` (`src/lib/demo/demo-store.ts`) so two-tab sync works identically without Supabase credentials.

## Consequences

- **Positive:** Even a forged broadcast event on the public channel can at most trigger one harmless refetch against the authoritative API, never injecting fake data or exposing other guests' private drafts.
- **Positive:** Signed image URLs stay fresh automatically during long review sessions.
- **Trade-off:** Updates incur a ~400 ms debounce + one HTTP GET rather than applying optimistic broadcast payloads directly, eliminating client state drift completely.
