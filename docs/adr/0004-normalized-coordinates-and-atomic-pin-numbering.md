# ADR 0004: Normalized Canvas Coordinates & Atomic `create_pin(...)`

**Status:** Accepted

## Context

Designs are reviewed across wildly varying screen widths (1440 px desktop, laptops, down to 320–390 px phones) and canvas zoom levels (50%–300%). Storing pin positions in raw pixels (`px`) would misplace markers across viewports and zoom/pan transforms. At the same time, two reviewers (or client and designer) can place pins on the same frame concurrently — computing `max(pin_number) + 1` in Node risks race conditions and `UNIQUE (frame_id, pin_number)` constraint failures.

## Decision

1. **Normalized `[0.0, 1.0]` Coordinates Only (`src/lib/canvas/coordinates.ts`):**
   - Point positions are computed relative to the rendered image bounding box via `getBoundingClientRect()` (`clamp((clientX - rect.left) / rect.width, 0, 1)`), automatically accounting for scroll and CSS zoom/pan transforms.
   - Dragged area boxes normalize to top-left origin (`min(x1, x2)`, `min(y1, y2)`) with positive dimensions (`abs(x2 - x1)`). If both axes are `< 0.015`, accidental micro-drags collapse into a `point` pin rather than an unreadable tiny box.
   - `NaN`, `Infinity`, negative values, and values `> 1` are clamped defensively both before persistence and during rendering, backed by Postgres `CHECK (x_norm >= 0 AND x_norm <= 1)` constraints.
2. **Atomic Pin Numbering via Postgres RPC `create_pin(...)` (`supabase/migrations/001_initial_schema.sql`):**
   - `POST /api/review/[token]/pins` never computes `pin_number` inside Node.
   - `create_pin(...)` locks the parent frame row with `SELECT ... FROM design_frames WHERE id = $1 FOR UPDATE`, derives the next sequential number atomically, and inserts both `pins` and the initial `pin_comments` row within one transaction.

## Consequences

- **Positive:** Pin placement renders accurately across every device width and stays race-free under concurrent client/owner review bursts.
- **Trade-off:** Because numbers are assigned at creation time (including client drafts), deleting a draft leaves a permanent number gap; this is accepted so submitted pin numbers (`#1`, `#2`) never shift after being referenced in chat.
