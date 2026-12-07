# System Architecture — SignOff

## 1. High-Level Topology

```mermaid
flowchart TD
    Owner["Owner Browser (/dashboard, /projects/[id])"] -->|Supabase Auth| OwnerAPI["Next.js Route Handlers (/api/projects/*)"]
    Client["Client Browser (/r/[token])"] -->|1. Share Token + Passcode| JoinAPI["POST /api/review/[token]/join"]
    JoinAPI -->|Sets HttpOnly Signed Cookie| Client
    Client -->|2. Pins, Comments, Approve| ReviewAPI["Next.js Route Handlers (/api/review/[token]/*)"]

    OwnerAPI -->|Upload PNG/JPG/WebP| Storage["Supabase Storage (design-assets)"]
    OwnerAPI --> DB["Supabase Postgres + RLS"]
    ReviewAPI -->|Validates getReviewActor + Policy Guard| DB

    ReviewAPI -->|Server Broadcast after commit| Realtime["Supabase Realtime Broadcast + Presence (review:shareToken)"]
    OwnerAPI -->|Server Broadcast after commit| Realtime
    Realtime --> Owner
    Realtime --> Client
    Owner <-->|Live Presence| Realtime
    Client <-->|Live Presence| Realtime

    Demo["Recruiter Sandbox (/demo)"] <-->|Standalone Fallback| LocalSync["BroadcastChannel + localStorage"]
```

---

## 2. Next.js App Router Structure

- `/` — Marketing landing page + clear CTA to `/demo` and `/login`
- `/login` — Freelancer sign-in / sign-up (Email/Password + Magic Link)
- `/dashboard` — Protected owner project list & quick project creation
- `/projects/[id]` — Owner workspace (version manager, upload modal, share link & passcode controls, live review canvas)
- `/r/[token]` — Zero-login Client Review Room (guest name/passcode gate → canvas + threads + Before/After + Approve)
- `/settings` — Owner account: studio name (shown to clients), email, password, sign out everywhere, delete account
- `/demo` — Standalone interactive portfolio sandbox (`v1` & `v2` sample project, cross-tab `BroadcastChannel('signoff-demo')` sync)

### 2a. Frontend Component Architecture (Atomic Design)

UI components under `src/components/` follow **Atomic Design**:

- `src/components/atoms/` — Indivisible UI primitives & indicators (`StatusBadge`, `PresenceAvatars`, `ConnectionBanner`)
- `src/components/molecules/` — Focused multi-element composites, dialogs, and upload/share forms (`ConfirmDialog`, `ApprovalDialog`, `RecordApprovalDialog`, `DeleteProjectDialog`, `CopyWaSummaryModal`, `SharePanel`, `CreateProjectModal`, `VersionUploadModal`, `SessionExpiredModal`, `ShortcutHelpModal`)
- `src/components/organisms/` — Interactive feature sections (`OwnerHeader`, `DesignCanvas`, `BeforeAfterSlider`, `ThreadSidebar`)
- `src/components/templates/` — Full workspace composition shells (`ReviewWorkspace`)
- `src/components/providers/` — Application context providers (`ToastProvider`)
- `src/app/**/page.tsx` — **Pages**: fetch data, enforce auth/session gates, and wire API or `/demo` handlers into Templates, Organisms, and Molecules.

Dependency rule: imports flow strictly downward (`Pages` → `Templates` → `Organisms` → `Molecules` → `Atoms`).

---

## 3. API Route Contracts

### Owner Endpoints (Require Authenticated Supabase User + Project Ownership)

| Method & Path                                                  | Purpose                                                                                                                    | Notes                                                                                                                                                                                                                                                                                                                                                                                     |
| -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/projects`                                            | List projects owned by current user                                                                                        | Includes version (`round_number`), `contract_config`, `final_approver_name`, `locale`, open-pin summary counts, and `newFeedbackCount`                                                                                                                                                                                                                                                    |
| `POST /api/projects`                                           | Create new project                                                                                                         | Generates high-entropy `share_token`; hashes optional passcode; validates optional `contract_config`, `final_approver_name`, and `locale` (`'id' \| 'en'`)                                                                                                                                                                                                                                |
| `PATCH /api/projects/[id]`                                     | Update title, client name, passcode, `contract_config`, `final_approver_name`, `locale`, `review_due_at`, or archive state | Owner only. Validates or clears optional settings; archiving logs `project_archived` / `project_unarchived`                                                                                                                                                                                                                                                                               |
| `DELETE /api/projects/[id]`                                    | Permanently delete a project                                                                                               | Body `{ confirmTitle }` must equal the project title (trimmed), else `400`. Deletes every Storage object under `projects/{projectId}/` first, then the row (children cascade). Irreversible                                                                                                                                                                                               |
| `POST /api/projects/[id]/seen`                                 | Mark project as viewed by owner                                                                                            | Sets `owner_last_viewed_at = now()`; called when `/projects/[id]` opens (resets the New Feedback Badge)                                                                                                                                                                                                                                                                                   |
| `POST /api/projects/[id]/versions/upload-urls`                 | Step 1 of an upload: get one signed Storage upload URL per frame                                                           | Body `{ files: [{ type, size }] }` (≤ 30 files, PNG/JPEG/WebP, ≤ 10 MB each). Returns `versionId` + `{ frameId, path, token }` per file. The browser then uploads each image **directly to Storage** (`uploadToSignedUrl`), because Vercel functions accept bodies of only ~4.5 MB                                                                                                        |
| `GET /api/cron/cleanup-uploads`                                | Daily Vercel Cron (`vercel.json`)                                                                                          | Requires `Authorization: Bearer $CRON_SECRET` (503 when unset). Deletes files in `projects/*/versions/{versionId}/` whose `versionId` has no `design_versions` row and that are older than 24 h: uploads that were never finalized                                                                                                                                                        |
| `POST /api/projects/[id]/versions`                             | Step 2: verify the uploaded objects and record the version (`v1`, `v2`, …) + frames                                        | Body `{ versionId, notes, frames: [{ frameId, path, title, width, height }] }`. Each object must sit at the exact issued path, exist, be ≤ 10 MB, and really be PNG/JPEG/WebP (checked from its first bytes). Any failure removes the uploaded objects (`400`). A concurrent upload claiming the same version number returns `409`. Logs `version_uploaded`; broadcasts `version_created` |
| `PATCH /api/projects/[id]/versions/[versionId]`                | Set version status to `changes_requested` (or back to `in_review`), edit notes                                             | Owner only; cannot modify an `approved` version; logs `changes_requested`                                                                                                                                                                                                                                                                                                                 |
| `PATCH /api/projects/[id]/versions/[versionId]/frames`         | Rename frames and/or reorder them                                                                                          | Body `{ frames: [{ id, title?, sortOrder? }] }`. Allowed on any version, including approved. Adding or removing frames is NOT supported: that happens only by uploading a new version                                                                                                                                                                                                     |
| `POST /api/projects/[id]/versions/[versionId]/record-approval` | Owner records an approval the client gave outside SignOff                                                                  | Body `{ clientName, source: 'whatsapp' \| 'email' \| 'meeting' \| 'other', note? }`. Same rules as client approve (latest version, `in_review`). Stores `approval_method = 'owner_recorded'`; the statement reads _"Dicatat oleh {owner} berdasarkan ACC dari {clientName} via {source}."_; broadcasts `version_approved`                                                                 |
| `GET /api/account` · `PATCH /api/account`                      | Read or update the owner profile (`studio_name`)                                                                           | Owner only. Email and password changes use Supabase Auth directly from the client                                                                                                                                                                                                                                                                                                         |
| `GET /api/analytics`                                           | Aggregated studio business & revision insights                                                                             | Owner only. Returns average days `v1 → ACC`, average revision rounds, category breakdown, Out of Scope pin ratio, and total contract + accepted addendum value                                                                                                                                                                                                                            |
| `DELETE /api/account`                                          | Delete the owner account                                                                                                   | Body `{ confirmEmail }`. Deletes all projects (as above), the profile, then the auth user via the admin client. Irreversible                                                                                                                                                                                                                                                              |
| `POST /api/projects/[id]/rotate-token`                         | Generate a new `share_token`                                                                                               | Old `/r/[token]` links, guest cookies and Realtime channel stop working; logs `share_token_rotated`                                                                                                                                                                                                                                                                                       |
| `POST /api/projects/[id]/change-orders`                        | Propose a paid Change Order (`extra_round` or `out_of_scope_pin`)                                                          | Owner only (`assertCanProposeChangeOrder`). Auto-marks target pin `out_of_scope` if needed; logs `change_order_proposed`; broadcasts `change_order_updated`                                                                                                                                                                                                                               |

### Review Endpoints (Require Owner Session OR Valid Guest Cookie for `token`)

| Method & Path                                                    | Purpose                                            | Notes                                                                                                                                                                                                                                                                                                                                                         |
| ---------------------------------------------------------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/review/[token]/join`                                  | Verify passcode (if set) & guest name              | Rate limited via `join_attempts`: 5 failed attempts per IP + project per 15 min → `429`. Issues `HttpOnly` HMAC cookie (`signoff_guest_<projectId>`)                                                                                                                                                                                                          |
| `GET /api/review/[token]`                                        | Fetch sanitized review state                       | Excludes `passcode_hash`; exposes normalized `contract_config`; issues signed image URLs with **1-hour TTL** (client re-fetches this endpoint when URLs expire)                                                                                                                                                                                               |
| `POST /api/review/[token]/pins`                                  | Create Pin (`point` or `box`) + first comment      | Runs `assertCanCreatePin()` (blocks `409 REVISION_QUOTA_EXCEEDED` for clients when `round_number >= includedRevisionRounds`), assigns `pin_number` via Postgres function `create_pin(...)`. Owner pins are submitted immediately and broadcast `pin_created`. Client pins are saved as **drafts** (`submitted_at = NULL`) and are NOT broadcast               |
| `POST /api/review/[token]/pins/submit`                           | Submit all of the caller's draft pins              | Sets `submitted_at = now()` on the caller's drafts (matched by `author_session_id`); re-checks `assertCanCreatePin()` (returns `409 REVISION_QUOTA_EXCEEDED` if blocked solely by quota exhaustion). Drafts on an older, non-approved version are still skipped and reported per version; logs `feedback_submitted`; broadcasts `pin_created` per pin         |
| `DELETE /api/review/[token]/pins/[pinId]`                        | Delete a pin                                       | **Client:** only their own drafts (`submitted_at IS NULL`, `author_session_id` matches). **Owner:** any pin on a non-approved version; logs `pin_deleted` (with pin number and first comment) and broadcasts `pin_deleted`. Otherwise `403` / `409` on approved versions                                                                                      |
| `PATCH /api/review/[token]/pins/[pinId]`                         | Update status, category, or `scope_status`         | **Owner:** any status, any category, plus `scope_status` (`in_scope` / `out_of_scope`, `assertCanSetPinScope`, logs `pin_scope_changed`). **Client:** only on their own submitted pins (`author_session_id` matches), only `in_progress`/`resolved` → `open` (reopen) and category; anything else `403`. `409` on approved versions. Broadcasts `pin_updated` |
| `POST /api/review/[token]/change-orders/[changeOrderId]/respond` | Client accepts or declines a proposed Change Order | **Client only** (`403` for owner). Body `{ decision: 'accepted' \| 'declined' }`. Atomic update (`status = 'proposed'`) prevents double-credit (`409`). Accepting updates `projects.contract_config` (`contractAmountIdr` + `includedRevisionRounds` for `extra_round`), logs `change_order_accepted`, and broadcasts `change_order_updated`                  |
| `PATCH /api/review/[token]/comments/[commentId]`                 | Edit own comment                                   | Author only (owner: `author_role = 'owner'`; client: `author_session_id` matches). Sets `edited_at`. `409` on approved versions. Broadcasts `comment_updated`                                                                                                                                                                                                 |
| `DELETE /api/review/[token]/comments/[commentId]`                | Delete own comment                                 | Author only. Soft delete: sets `deleted_at`, clears `body`; the thread shows "Komentar dihapus". Deleting a pin's first comment keeps the pin. `409` on approved versions. Logs `comment_deleted`; broadcasts `comment_updated`                                                                                                                               |
| `POST /api/review/[token]/pins/[pinId]/comments`                 | Add reply to pin thread                            | Validates non-empty body; replies only allowed on submitted pins (`409` on drafts); logs `comment_added`; broadcasts `comment_created`                                                                                                                                                                                                                        |
| `POST /api/review/[token]/pins/[pinId]/vote`                     | Toggle `+1` upvote on a submitted pin              | Any joined actor (`owner` or `client`) via `assertCanTogglePinVote()`. Updates `pin_votes`, broadcasts `pin_updated`                                                                                                                                                                                                                                          |
| `POST /api/review/[token]/pins/[pinId]/verify-fix`               | Confirm (`✓ Sudah OK`) or reject (`✗ Belum`) fix   | **Client only** (`assertCanVerifyPinFix()`). Body `{ decision: 'confirmed' \| 'rejected', comment? }`. Confirmed sets `client_verified_at`; rejected reopens to `open` and optionally inserts comment; logs `fix_confirmed` / `fix_rejected`; broadcasts `pin_updated`                                                                                        |
| `POST /api/review/[token]/versions/[versionId]/approve`          | Lock version as `approved`                         | **Client only** (and must match `final_approver_name` if set, else `403 DESIGNATED_APPROVER_ONLY`). Body: `{ confirmName, agreed: true }`. Only the latest `in_review` version can be approved (`409`). Server builds `approval_statement` in `project.locale` (`id` / `en`), records approval fields, and broadcasts `version_approved`                      |

All mutation endpoints (owner and review) broadcast their event **after** the database write commits (see §5). The frames endpoint broadcasts `frames_updated`; archiving and unarchiving broadcast `project_archived` with `{ archived: true | false }`.

**Archived projects:** `/r/[token]` stays readable, but every review mutation (pins, comments, status, approve, submit) returns `409` with reason `archived` until the owner unarchives. `assertCanCreatePin()` also rejects archived projects.

---

## 4. Normalized Coordinate System (`src/lib/canvas/coordinates.ts`)

- All coordinates are stored relative to the image container's rendered bounding box in `[0.0, 1.0]`:
  - `x_norm = clamp((clientX - rect.left) / rect.width, 0, 1)`
  - `y_norm = clamp((clientY - rect.top) / rect.height, 0, 1)`
- **Area Box Drag Normalization:** Dragging in any direction (right-to-left, bottom-to-top) normalizes `x_norm = min(x1, x2)`, `y_norm = min(y1, y2)`, `w_norm = abs(x2 - x1)`, `h_norm = abs(y2 - y1)`. If `w_norm < 0.015 && h_norm < 0.015`, treat accidental micro-drag as a `point` pin or cancel.
- **Zoom & Pan:** Zoom (`0.5` to `3.0`) wraps the canvas content inside a single transform layer so `getBoundingClientRect()` on the inner image surface automatically accounts for zoom & pan offsets.

---

## 5. Realtime Synchronization

- **Why not `postgres_changes`:** It enforces RLS `SELECT`. Guests have no Supabase session and anon reads are blocked, so guests would receive nothing. SignOff therefore uses **server-sent Realtime Broadcast** only.
- **Channel Naming:** `review:${shareToken}`. The topic is unguessable, and knowing the token already grants review access. Rotating `share_token` kills the old channel automatically.
- **Server Broadcast:** After a mutation commits, the Route Handler sends the event through the server-only admin client. Clients NEVER write to the database through Realtime.
- **Events:** `pin_created`, `pin_updated`, `pin_deleted`, `comment_created`, `comment_updated`, `version_created`, `version_approved`, `version_updated` (owner switched a version to/from "Revisi diminta" or edited its notes), `frames_updated`, `project_archived`, `change_order_updated`. Payloads are sanitized and use the same shapes returned by `GET /api/review/[token]` (no `passcode_hash`, no `owner_id`).
- **Presence Payload:** `{ actorName, role: 'owner' | 'client', activeFrameId, joinedAt }`. Owner and guests join the same channel for Broadcast + Presence.
- **Drafts:** Draft pins are never broadcast. They appear to others only after `/pins/submit`.
- **Events are signals, never data:** The channel is public, so anyone holding the share token can also _send_ broadcasts. Clients therefore never apply an event payload to state. `useReviewRealtime` batches events (400 ms debounce) and calls `onSignal`, and the page refetches the authoritative bundle from the API. A forged event can at most cause one extra refetch.
- **Resync:** The hook also signals `resync` after a reconnect, when the browser comes back online, and when the tab becomes visible again (events sent meanwhile are lost, and signed image URLs may have expired). A 50-minute timer is the last safety net for signed URLs.
- **`/demo` Parity:** Uses `BroadcastChannel('signoff-demo')` + `localStorage` so recruiters can test two-tab sync offline or without Supabase credentials.
- **Lazy SDK:** The Supabase browser SDK is loaded with a dynamic `import()` after the page is on screen (`loadBrowserSupabaseClient()`); the channel subscribes once it arrives and is skipped if the component already unmounted (ADR 0008).

---

## 6. Rendering & Caching Strategy

| Route                                                                                          | Rendering                | Why                                                                            |
| ---------------------------------------------------------------------------------------------- | ------------------------ | ------------------------------------------------------------------------------ |
| `/`, `/privasi`, `/demo`, `/login`, `/reset-password`, `/dashboard`, `/analytics`, `/settings` | Static (`○`), CDN-cached | No server data in the shell; user data is fetched from the API in the browser. |
| `/projects/[id]`, `/r/[token]`                                                                 | Dynamic (`ƒ`)            | Dynamic segment; the bundle itself is fetched client-side from the API.        |
| `/r/[token]` metadata (`layout.tsx`)                                                           | Dynamic                  | The WhatsApp preview needs the project title and studio name (ADR 0007).       |
| `/api/**`, `/auth/callback`                                                                    | Dynamic                  | Route handlers.                                                                |

- **Never** call `cookies()`/`headers()` in a shared Server Component (root `layout.tsx`, `not-found.tsx`): it turns every route dynamic. UI hints such as "signed in?" use `hasSupabaseAuthCookie()` in the browser.
- **Cache headers** ([next.config.ts](../next.config.ts)): `/brand/:path*` and `/demo/:path+` (files only, never the `/demo` HTML) get `max-age=86400, stale-while-revalidate=604800`. Private pages and endpoints get `X-Robots-Tag: noindex, nofollow` (ADR 0009).
- **Budget:** keep the _First Load JS_ of the client review page (`/r/[token]`) at or below ~135 kB; it is opened from WhatsApp on phones. Check the `npm run build` table when adding dependencies.

---

## 7. Smart Bilingual Locale Resolution (`src/lib/i18n/detect.ts` & `src/middleware.ts`)

UI and auth email copy adapt cleanly between Indonesian (`id`) and English (`en`) without calling `cookies()`/`headers()` inside shared Server Components (preserving static `○` shells per ADR 0008):

1. **URL Override (`?lang=id|en` or `?locale=...`):** Immediate shareable override without overwriting saved preferences.
2. **Explicit User Choice (`localStorage` `signoff_ui_locale` + cookie `signoff_locale`):** Clicking `ID | EN` always takes permanent precedence across tabs (`storage` event sync) and sessions.
3. **Edge Geo-IP + `Accept-Language` Hint (`src/middleware.ts` → `signoff_geo_locale`):** On hosts with CDN Geo-IP headers (`x-vercel-ip-country` / `cf-ipcountry`), `ID` resolves to `"id"` even when the user's OS/browser is set to `en-US`, while non-`ID` visitors default to `"en"` (unless their `Accept-Language` explicitly prefers `id`/`in`).
4. **Zero-Server Client Fallback:** Without Edge Geo-IP headers (local dev / offline), Indonesian timezones (`Asia/Jakarta`, `Asia/Pontianak`, `Asia/Makassar`, `Asia/Jayapura`) resolve to `"id"`, regional non-Indonesian timezones pair with `navigator.languages`, and headless/UTC environments fall back safely to `"id"`.
5. **Context & SEO Localization:** Client Review Links (`/r/[token]`) follow `project.locale` across workspace UI, WhatsApp/OpenGraph metadata, and generated `1200×630` preview cards (`id_ID` / `en_US`); public SEO routes declare bilingual `hreflang` alternates (`id`, `en`, `x-default`), `sitemap.xml` alternates, and `inLanguage: ["id", "en"]` JSON-LD (`IDR` & `USD` offers); Supabase Auth emails receive `user_metadata.locale` on sign-up, Magic Link, and email-change requests.
