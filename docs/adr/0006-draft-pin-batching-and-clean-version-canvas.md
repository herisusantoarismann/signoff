# ADR 0006: Client Draft Pin Batching & Clean Version Canvas Rule

**Status:** Accepted

## Context

When reviewing designs via a shared link, clients frequently drop a pin, immediately reconsider, move it elsewhere, and add 4–5 more notes before finishing their pass. Pushing every individual draft tap live to the designer would spam notifications and badges before the client even finishes reviewing the page. Similarly, uploading a new design version (`v2`) with all `v1` pins auto-copied onto `v2`'s updated layout would clutter the new canvas with misaligned pins.

## Decision

1. **Client Draft Pin Batching (`submitted_at`):**
   - Pins created by `client` via `POST /api/review/[token]/pins` are saved with `submitted_at = NULL`, visible solely to their author (`author_session_id = guestId`), **excluded** from `"new feedback"` dashboard counts, **excluded** from WhatsApp summaries, and **never** emitted via Realtime Broadcast.
   - Once finished reviewing, the client clicks `"Kirim Semua Feedback"` (`POST /api/review/[token]/pins/submit`) to stamp `submitted_at = now()`, record one `feedback_submitted` activity row, and broadcast to the designer.
   - Pins created by `owner` publish immediately (`submitted_at = now()`) without draft mode.
2. **Clean Version Canvas Rule + `"Intip Pin v1"` Ghost Overlay:**
   - Every new version (`v2`, `v3`, ...) starts with a clean canvas; prior pins stay attached to their original `frame_id`.
   - To check whether prior feedback was resolved, reviewers can toggle **"Intip Pin v1"** in [DesignCanvas.tsx](../../src/components/organisms/DesignCanvas.tsx), overlaying matching-title previous-version pins as non-interactive ghost markers (with optional Client Fix Confirmation checks).
3. **Centralized Policy Guard (`src/lib/future/revision-policy.ts`):**
   - All pin/comment mutations and version approvals pass through `assertCanCreatePin()` / `assertCanMutateReview()`, which block writes on `approved` versions or `archived` projects (`409`) and enforce revision quotas (`REVISION_QUOTA_EXCEEDED`).

## Consequences

- **Positive:** Client feedback arrives structured in meaningful batches, half-written drafts stay private, and `v2` stays free of stale shifted pins.
- **Trade-off:** Clients make one explicit click on the sticky submit CTA (with automatic safety handling in `ApprovalDialog` if drafts still exist when approving).
