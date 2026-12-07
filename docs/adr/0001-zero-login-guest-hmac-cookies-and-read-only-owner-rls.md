# ADR 0001: Zero-Login Guest HMAC Cookies & Read-Only Owner RLS

**Status:** Accepted

## Context

SignOff requires two roles collaborating on the same review canvas:

1. **Designer (`owner`):** full authenticated account via Supabase Auth.
2. **Client (`client`):** recipient of `/r/[token]` via WhatsApp or email who **must never be forced to register or log in** (onboarding friction stalls client sign-off).

Writing directly from the browser to Supabase using the `anon` key would require opening `anon` RLS policies for `INSERT`/`UPDATE`/`DELETE`, creating risk of cross-project access or role spoofing. Meanwhile, in the initial schema (`001_initial_schema.sql`), `FOR ALL` owner policies also allowed an authenticated owner to use their own JWT directly against Postgres/Storage — potentially forging `approval_method = 'client_link'`, placing pins under a `client` identity, or swapping frames after a version was already approved.

## Decision

1. **All mutations (`client` and `owner`) must go through Next.js Route Handlers** (`src/app/api/**`) using the server-only admin client (`src/lib/supabase/admin.ts`) after passing `getReviewActor()` (`src/lib/security/actor.ts`) or `requireOwnerProject()` (`src/lib/supabase/http.ts`) and policy guards in `src/lib/future/revision-policy.ts`.
2. **Guest client sessions use an `HttpOnly` HMAC-SHA256 signed cookie** (`signoff_guest_${projectId}`, signed with `jose` and `GUEST_SESSION_SECRET`, 7-day expiry) carrying `{ projectId, shareToken, guestId, guestName, role: 'client' }`. Rotating `share_token` automatically invalidates all prior guest cookies.
3. **Owner RLS is locked down to read-only (`FOR SELECT` only)** in `supabase/migrations/002_owner_read_only_rls.sql` across tables (`profiles`, `projects`, `design_versions`, `design_frames`, `pins`, `pin_comments`, `project_activity`) and `storage.objects`. `join_attempts` has no public RLS policies at all.

## Consequences

- **Positive:** `author_role`, `author_name`, `author_session_id`, and `approval_method` are always server-derived rather than trusted from client HTTP payloads. Neither anonymous guests nor owners can tamper with the audit trail or bypass locked `approved` versions directly in Postgres.
- **Positive:** Static verification in `src/__tests__/rls-migration-invariants.test.ts` ensures write RLS policies for anon/owners are never accidentally reopened.
- **Trade-off:** Every new data-mutating feature requires a Route Handler backed by the server admin client; the browser client (`src/lib/supabase/client.ts`) is strictly limited to Supabase Auth and Realtime subscriptions.
