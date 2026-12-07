# Architecture Decision Records (ADRs) — SignOff

This folder documents the core architectural decisions in **SignOff**: the constraints and problem context, chosen design, rejected alternatives, and technical trade-offs for engineers maintaining or extending the codebase.

---

## ADR Index

| No.                                                                   | Title                                                        | Status   | Area                          |
| --------------------------------------------------------------------- | ------------------------------------------------------------ | -------- | ----------------------------- |
| [0001](0001-zero-login-guest-hmac-cookies-and-read-only-owner-rls.md) | Zero-Login Guest HMAC Cookies & Read-Only Owner RLS          | Accepted | Security, Auth & Database     |
| [0002](0002-signal-only-realtime-broadcast-and-refetch.md)            | Signal-Only Realtime Broadcast & Authoritative Refetch       | Accepted | Realtime & State Sync         |
| [0003](0003-direct-to-storage-signed-uploads-and-orphan-cleanup.md)   | Direct-to-Storage Signed Uploads & Daily Orphan Cleanup      | Accepted | Storage, Vercel Limits & Cron |
| [0004](0004-normalized-coordinates-and-atomic-pin-numbering.md)       | Normalized Canvas Coordinates & Atomic `create_pin(...)`     | Accepted | Canvas Math & Concurrency     |
| [0005](0005-postgres-backed-passcode-rate-limiting.md)                | Postgres-Backed Passcode & Guest Rate Limiting               | Accepted | Abuse Protection & Free Tier  |
| [0006](0006-draft-pin-batching-and-clean-version-canvas.md)           | Client Draft Pin Batching & Clean Version Canvas Rule        | Accepted | Product Workflow & UX         |
| [0007](0007-static-landing-code-splitting-and-centralized-seo.md)     | Static Landing Isolation, Dynamic Overlays & Centralized SEO | Accepted | Web Performance & SEO         |
| [0008](0008-static-shells-and-lazy-supabase-sdk.md)                   | Static Page Shells & Lazy-Loaded Supabase Browser SDK        | Accepted | Web Performance               |
| [0009](0009-crawlable-noindex-for-private-pages.md)                   | Private Pages Stay Crawlable but Always `noindex`            | Accepted | SEO & Privacy                 |

---

## When to Author a New ADR

Add a new `NNNN-short-slug.md` file before changing any invariant in [AGENTS.md](../../AGENTS.md), replacing auth/storage/realtime strategies, introducing new tables in `supabase/migrations/`, or starting a major post-MVP capability ([FUTURE_ROADMAP.md](../FUTURE_ROADMAP.md)). Standard structure:

- **Status** (`Proposed` | `Accepted` | `Superseded by NNNN`)
- **Context** (product constraints, free-tier limits, or security threats)
- **Decision** (chosen approach and key files involved)
- **Consequences** (benefits, trade-offs, and invariants to preserve)
