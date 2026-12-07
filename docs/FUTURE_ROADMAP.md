# Future Roadmap — SignOff (Phase 3–4)

This document captures upcoming features (**Phase 3–4**) and how to implement them cleanly on top of the current v1.1.0 codebase **while staying $0 / Free-Tier friendly**. Completed MVP and Phase 2 releases are documented in [CHANGELOG.md](../CHANGELOG.md).

---

## Phase 3 — Workflow Automation & Multi-Format Media (Zero-Paid-Server Strategy)

### 3.1 Multi-Page PDF Proofing (Free Client-Side)

- **Schema Hook Already in MVP:** `design_frames.media_type = 'pdf_page'`, `frame_meta = { pageNumber }`.
- **Strategy:** Render PDF pages in the browser via `pdfjs-dist` (avoiding server CPU limits on Vercel).

### 3.2 A/B Concept Vote Mode

- Present 2–3 initial design concepts side-by-side (`Concept A` vs `Concept B`) so clients vote on a winning direction before starting revision rounds.

### 3.3 Chrome Extension Full-Page Capture + Console Telemetry (Replaces Headless Proxy & `<script>` Tags)

- Instead of building an expensive headless Playwright server or `<iframe>` reverse proxy (which websites block via `X-Frame-Options`), build a lightweight **SignOff Chrome Extension**:
  - Captures full-page Desktop (`1440px`) and Mobile (`390px`) screenshots directly from the freelancer's browser.
  - Captures real URL, viewport, browser version, and recent console errors (like BugHerd) and uploads directly to a SignOff version.

### 3.4 Two-Way HP & Laptop Notifications (Web Push, Email Fallback & Anti-Spam Batching)

- **Schema Hook Already in MVP:** `project_activity` event stream (`src/app/manifest.ts` PWA manifest is already in place).
- **Channel 1 — Native Web Push (PWA + VAPID, $0):**
  - Minimal Service Worker (`public/sw.js`) + `web-push` signed with free **VAPID** keys (`NEXT_PUBLIC_VAPID_PUBLIC_KEY` + server-only `VAPID_PRIVATE_KEY`), removing the need for paid push providers or app store releases.
  - **`push_subscriptions` table (additive migration):** binds browser endpoints to either `owner_id` (freelancer laptop/phone) or zero-login `(project_id, guest_session_id)` (client on `/r/[token]` without creating an account).
  - **Mobile Edge UX:** show friendly guidance for WhatsApp's in-app WebView ("Open in Chrome/Safari to enable notifications") and iOS Safari 16.4+ (**"Add to Home Screen"** required by Apple for OS push).
- **Channel 2 — Optional Zero-Login Email Fallback:**
  - Client on `/r/[token]` can optionally leave a notification email (for iOS Safari without Home Screen install or corporate browsers blocking Web Push); freelancer uses their authenticated email toggle. Delivered via Resend Free Tier (`3,000/mo`) or optional Discord/Slack/Telegram webhooks.
- **Anti-Spam Dispatch Policy:**
  - **Instant Push/Alert:** high-signal milestones (`version_uploaded` → `"v2 siap direview"`, `version_approved`, `change_order_proposed` / `change_order_accepted`, `payment_proof_submitted`).
  - **Batched Digest (3–5 min window):** `comment_added` and bulk `pin_resolved` updates collapse into one concise notification instead of pinging per pin.

### 3.5 HTML5 Video Timecode Pinning (inspired by Frame.io)

- **Schema Hook Already in MVP:** `design_frames.media_type = 'video'`, `frame_meta = { durationMs }`; add `timestamp_ms` to `pins`.
- **Free-Tier Storage Strategy:** Enforce strict short-clip size limits on Supabase 1 GB free tier, OR connect **Cloudflare R2** (10 GB/month free egress).

### 3.6 Voice-Note Comments

- Clients (especially on mobile) can hold-to-record a short voice note instead of typing, matching the WhatsApp habit.
- **Limits:** max 60 seconds, recorded as Opus/WebM via `MediaRecorder` (~100–200 KB each), stored in `design-assets` under `projects/{projectId}/audio/{commentId}.webm` and served via signed URLs.
- **Schema:** add `pin_comments.attachment_path text NULL` + `attachment_kind text NULL ('audio')` (additive). Server validates MIME and size like image uploads.

### 3.7 Export to Developer Task Tools

- Send submitted pins to GitHub Issues, Linear, or Trello, or download as CSV / Markdown.
- Each task includes pin number, category, comment thread, deep link (`?frame=...&pin=...`), and a cropped screenshot of the pinned area (cropped client-side from the frame image).
- Owner connects integrations with their own tokens, stored encrypted server-side; free-tier APIs only.

---

## Phase 4 — Agency Scale & Monetization

- **Team Workspaces & Roles (`Owner`, `Designer`, `Reviewer`)** + **`Internal-Only` Private Notes** (inspired by Pastel, using `pins.visibility = 'internal_team'`).
- **Custom White-Label Branding:** Custom logo, accent color, and custom domain for `/r/[token]`.
- **Client Portal:** One persistent link per client (e.g. `/c/[clientToken]`) listing all of that client's projects, approval history, and Change Orders, so SignOff becomes the freelancer's client "office" instead of one-off links. Requires a `clients` table and `projects.client_id` (additive).
- **Two-Track Zero-Escrow Payments (Upon Change Order or Final Sign-Off Approval):**
  SignOff never holds client funds (avoiding PJP/escrow licensing and PT/CV requirements for personal projects); money goes straight from client to freelancer via two selectable tracks:
  1. **Track 1 — Automated (_BYO Gateway + Webhook_):** Freelancer stores encrypted API/webhook credentials for their own Midtrans (including Personal/Individu accounts), Xendit, Mayar, or Stripe account. SignOff generates payment links via their account API and listens to cryptographically verified **webhooks** (`settlement` / `paid`) to auto-mark items `paid` and notify both parties in real time.
  2. **Track 2 — Manual (_Bank Transfer, E-Wallet, QRIS + Proof Upload_):** Freelancer configures bank account details, e-wallet numbers, or a static QRIS image. After paying, the client selects the payment option and uploads a **transfer receipt screenshot** via SignOff's existing direct-to-Storage signed upload + magic-byte validation flow (`design-assets`), triggering a `payment_proof_submitted` activity event and instant **Push/Email notification** so the freelancer can verify and click **"Konfirmasi Lunas"** (`paid`) or reject with a reason.
