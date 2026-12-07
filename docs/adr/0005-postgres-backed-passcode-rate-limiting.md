# ADR 0005: Postgres-Backed Passcode & Guest Rate Limiting

**Status:** Accepted

## Context

Optional 4-digit project passcodes offer only 10,000 combinations (`0000`–`9999`), making brute-force protection on `POST /api/review/[token]/join` mandatory. Because serverless functions on Vercel do not share memory across instances and SignOff targets a **$0 Free Tier** footprint without external services such as Redis/Upstash, in-memory rate limiters fail and paid Redis add-ons are avoided.

## Decision

1. **`join_attempts` Ledger Table in Postgres (`supabase/migrations/001_initial_schema.sql`):**
   - Logs join attempts by `project_id`, `ip_hash` (SHA-256 of client IP + `IP_HASH_SECRET` — raw IPs are never stored), `success`, and `attempted_at` indexed on `(project_id, ip_hash, attempted_at)`.
   - Client IPs are extracted strictly from trusted platform headers (`x-vercel-forwarded-for`, `x-real-ip`) before falling back to `x-forwarded-for`.
2. **Atomic "Insert Failed Row First, Then Count" Ordering (`src/app/api/review/[token]/join/route.ts`):**
   - Every passcode attempt **first inserts** a row marked `success = false`, then counts recent failures within the 15-minute window (> 5 failures per `project_id + ip_hash`, or > 50 failures cross-IP per project to blunt distributed guessing).
   - If over threshold, the server immediately rejects with `429` **without** running CPU-costly `scryptSync` verification. If the passcode passes under the limit, that row is updated to `success = true`.
3. **Guest Feedback Flood Limits (`src/lib/security/input-limits.ts`):**
   - Caps guest writes on `POST .../pins` and `POST .../comments` to `20` writes per minute (`assertGuestNotFlooding` counts recent rows in `pins` + `pin_comments` -> `429`), and enforces a `2,000`-character limit per comment.

## Consequences

- **Positive:** Stays $0 on Vercel + Supabase Free Tier while preventing _parallel burst bypasses_ (10 simultaneous requests cannot all observe "0 prior failures").
- **Positive:** Zero raw client IP addresses are ever written to Postgres.
- **Trade-off:** Each passcode join executes 1–2 lightweight indexed queries, well within free-tier headroom for design review traffic.
