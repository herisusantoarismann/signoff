# SignOff

> **Visual Review & Revision Control Built for Clean Client Sign-Off.**  
> Share a single review link with clients via WhatsApp or email. Clients place revision pins directly on designs without creating an account, designers upload clean new versions (`v1` -> `v2` + Before/After & pixel diff), and every round ends with an auditable final sign-off (`ACC`).

---

## Why SignOff Exists

Design feedback over chat threads breaks down fast ("nudge the left title a bit", mixed-up file versions, and unrecorded final approvals). SignOff replaces that chaos with one deterministic workflow:

1. **Owner Upload & Share:** Designers sign in, create a project (optionally configuring contract scope, included revision rounds, designated final approver, and bilingual UI language `ID` / `EN`), upload frames directly to private Supabase Storage (`v1`), and share `/r/[token]` (with optional 4-digit passcode).
2. **Zero-Login Client Review:** Clients open the link without signing up, drop point or box pins (saved privately as **drafts** first), and click **Send All Feedback** (`"Kirim Semua Feedback"`) to submit them together cleanly.
3. **Revision, Scope Control & Clean Canvas:** Designers reply to threads, move cards across Canvas or Kanban (`open` -> `in_progress` -> `resolved`), tag out-of-scope pins or propose paid Change Orders, upload `v2` onto a clean canvas (old pins stay inspectable via **Intip Pin v1** with client Fix Confirmation, **Before/After Slider**, and **Visual Diff**), and close the loop.
4. **Locked Sign-Off & Certificate:** When the client clicks **Approve** (or the designer logs an external sign-off via **Record ACC**), the version locks (`approved`, blocking further mutations with `409 Conflict`), stores a bilingual approval statement, and unlocks a printable **Sign-Off Certificate & Revision Report (PDF)** plus a WhatsApp-ready summary.

Try the full interactive workflow with zero database setup at [`/demo`](/demo) (standalone using `localStorage` + `BroadcastChannel('signoff-demo')`).

---

## Tech Stack

- **Framework:** Next.js 15 (App Router), React 19, TypeScript (`strict`), Tailwind CSS v4, `lucide-react`
- **Database, Auth, Storage, Realtime:** Supabase (PostgreSQL + RLS, Auth, Private Storage bucket `design-assets`, Realtime Broadcast & Presence)
- **Guest Auth & Crypto:** `jose` (HMAC-SHA256 `HttpOnly` guest cookies) + Node `crypto` (`scryptSync`, `timingSafeEqual`, `sha256`)
- **i18n & Smart Locale Detection:** Bilingual `ID` / `EN` dictionaries, Edge Geo-IP + `Accept-Language` middleware hint (`signoff_geo_locale`), timezone + browser fallback, and manual `ID | EN` toggle
- **Testing & Hosting Target:** Vitest + `@testing-library/react`, Playwright (Edge), Vercel (Free Tier) + Supabase (Free Tier)

---

## Local Quickstart

### Option A — Demo Mode Only (No Env / Database Required)

```powershell
npm install
npm run dev
```

Open `http://localhost:3000/demo` in two separate tabs to see real-time sync between client and designer roles.

### Option B — Full Stack with Supabase

1. **Create a Supabase project** and run the SQL migration files **in order** inside **Supabase Dashboard → SQL Editor**:
   1. [supabase/migrations/001_initial_schema.sql](supabase/migrations/001_initial_schema.sql) — core tables, atomic `create_pin(...)` RPC, and private Storage bucket `design-assets`.
   2. [supabase/migrations/002_owner_read_only_rls.sql](supabase/migrations/002_owner_read_only_rls.sql) — restricts owner RLS policies to read-only (`FOR SELECT` only) so all mutations must pass through Route Handlers.
   3. [supabase/migrations/003_change_orders.sql](supabase/migrations/003_change_orders.sql) — contract quota `contract_config`, `scope_status`, and paid `change_orders` addendums.
   4. [supabase/migrations/004_collab_fix_and_locale.sql](supabase/migrations/004_collab_fix_and_locale.sql) — `final_approver_name`, per-project `locale`, `pin_votes`, `client_verified_at`, and `owner_project_analytics` view.
   5. [supabase/migrations/005_workflow_and_media.sql](supabase/migrations/005_workflow_and_media.sql) — `concept_votes`, `owner_api_tokens`, push/email subscriptions & notification batch queue, video timecodes, voice notes, and developer task exports.
   6. [supabase/migrations/006_agency_scale_and_payments.sql](supabase/migrations/006_agency_scale_and_payments.sql) — `team_members` roles & `internal_team` notes, white-label branding, Client Portal (`clients`), and Two-Track zero-escrow payments (`owner_payment_configs`, `payment_invoices`).
2. **Prepare `.env.local`:** copy [.env.example](.env.example) to `.env.local` and fill in:
   - `NEXT_PUBLIC_SUPABASE_URL` (or `SUPABASE_URL`, auto-bridged in [next.config.ts](next.config.ts))
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` _(server-only)_
   - `GUEST_SESSION_SECRET` _(min 32 random characters, server-only)_
   - `IP_HASH_SECRET` _(secret for hashing client IPs in `join_attempts`, server-only)_
   - `CRON_SECRET` _(bearer token for `/api/cron/cleanup-uploads` configured in [vercel.json](vercel.json))_
3. **Configure Supabase Auth URLs & Templates:**
   - Under **Authentication → URL Configuration**, add `http://localhost:3000/auth/callback` and `http://localhost:3000/reset-password` to **Redirect URLs** (for production, point **Site URL** to your production domain and add production callbacks).
   - Under **Authentication → Email Templates**, paste the bilingual templates from [supabase/templates/](supabase/templates/README.md).
4. **Run server & verify:**

   ```powershell
   npm run dev
   npm run check     # typecheck + lint + format:check + unit tests
   npm run build
   ```

   Want to contribute? Read [CONTRIBUTING.md](CONTRIBUTING.md) first for branch conventions, commit format, and automated checks.

---

## Repository Structure

```text
src/
├── middleware.ts                # Edge Geo-IP + Accept-Language cookie hint (keeps pages static ○)
├── app/                         # Next.js App Router Pages, Layouts, Metadata, & API Route Handlers
│   ├── api/
│   │   ├── account/             # GET/PATCH studio profile, DELETE account + all project storage
│   │   ├── analytics/           # Aggregated owner studio revision & contract metrics
│   │   ├── cron/cleanup-uploads/# Daily orphan upload cleanup (>24h) protected by CRON_SECRET
│   │   ├── projects/            # Owner CRUD, upload-urls, versions, frames, change-orders, record-approval
│   │   └── review/[token]/      # Client & owner endpoints (join gate, pins, submit, vote, verify-fix, change-orders, comments, approve)
│   ├── r/[token]/               # Zero-login client review room (+ bilingual WhatsApp/OG metadata & PNG card)
│   ├── projects/[id]/           # Owner workspace (realtime sync, share, upload, change orders, archive, delete)
│   ├── dashboard/               # Owner project list, status filters & search
│   ├── analytics/               # Studio revision & revenue analytics dashboard
│   ├── demo/                    # Offline-ready interactive portfolio sandbox
│   ├── opengraph-image.tsx      # Static 1200×630 landing OG cover
│   ├── robots.ts & sitemap.ts   # Crawler rules & bilingual hreflang sitemap (/, /demo, /privasi)
│   ├── manifest.ts              # Web app manifest (name, colors, icons)
│   └── page.tsx                 # CDN-cached static landing page + bilingual JSON-LD
├── components/                  # Atomic Design (dependencies flow strictly downward)
│   ├── atoms/                   # StatusBadge, ContractQuotaBadge, ScopeBadge, UpvoteButton, LocaleToggle, PresenceAvatars, ConnectionBanner, InlineError, LandingAuthLink
│   ├── molecules/               # Modals & panels (SharePanel, ApprovalDialog, SignOffCertificateModal, ChangeOrderModal, ChangeOrderBanner, ContractConfigFields, SignOffSeal, VersionUploadModal, etc.)
│   ├── organisms/               # OwnerHeader, DesignCanvas, KanbanBoard, BeforeAfterSlider, ThreadSidebar
│   ├── templates/               # ReviewWorkspace (core workspace shell)
│   └── providers/               # ToastProvider, LocaleProvider
└── lib/
    ├── canvas/                  # Normalized [0, 1] coordinates (coordinates.ts) & pixel visual diff (image-diff.ts)
    ├── demo/                    # Standalone /demo store via localStorage + BroadcastChannel
    ├── domain/                  # Core TypeScript domain types
    ├── future/                  # Centralized policy guard (revision-policy.ts), quota, change-order & analytics engines
    ├── i18n/                    # Bilingual ID/EN dictionaries, error localization & smart client/edge locale detection
    ├── security/                # getAuthenticatedOwner, getReviewActor, HMAC guest cookie, scrypt, rate-limit, redirect
    ├── seo/                     # Single source of truth metadata, hreflang, canonical URLs, sitemap, robots, JSON-LD, bilingual review OG
    ├── supabase/                # client-lazy (browser), server (SSR), admin (server-only), broadcast & realtime hook
    ├── upload/                  # Magic-byte sniffing, path validation, direct client upload, orphan cleanup
    └── utils/                   # Date formatting, WhatsApp summary, activity formatter, release notes
supabase/
├── migrations/                  # Ordered SQL migrations (001, 002, 003, 004, ...)
└── templates/                   # Bilingual Supabase Auth email HTML templates + recommended subjects
```

---

## Architectural Invariants (Must Be Preserved)

The full specification lives in [AGENTS.md](AGENTS.md). Key rules before changing any code:

1. **Never import [src/lib/supabase/admin.ts](src/lib/supabase/admin.ts)** or expose `SUPABASE_SERVICE_ROLE_KEY`, `GUEST_SESSION_SECRET`, `IP_HASH_SECRET`, or `CRON_SECRET` in Client Components.
2. **Never open direct anonymous or owner write RLS policies on tables or Storage.** Every mutation goes through API Route Handlers checked by `getReviewActor()` / `requireOwnerProject()` and centralized guards in [src/lib/future/revision-policy.ts](src/lib/future/revision-policy.ts).
3. **Realtime Broadcast is a refetch signal only.** Clients never apply Broadcast payloads directly to state (`useReviewRealtime` debounces 400 ms and refetches from the API).
4. **Coordinates are normalized `[0.0, 1.0]` only** via [src/lib/canvas/coordinates.ts](src/lib/canvas/coordinates.ts), and pin numbers are assigned atomically through Postgres RPC `create_pin(...)`.
5. **Preserve Atomic Design layering:** `atoms` -> `molecules` -> `organisms` -> `templates` -> `app/**/page.tsx` (lower layers must never import higher layers).
6. **Keep shared Server Components static (`○`):** root `layout.tsx` and `not-found.tsx` never call `cookies()` or `headers()` (ADR 0008).

---

## Documentation Map

| Topic                                                        | Document                                               |
| ------------------------------------------------------------ | ------------------------------------------------------ |
| Coding rules, formatting & test Definition of Done           | [docs/CODING_RULES.md](docs/CODING_RULES.md)           |
| Contribution workflow, commits, PRs & CI automation          | [CONTRIBUTING.md](CONTRIBUTING.md)                     |
| Testing guide, helpers & E2E pitfalls                        | [docs/TESTING.md](docs/TESTING.md)                     |
| Supabase/Vercel deployment & launch smoke test               | [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)               |
| Architecture Decision Records (ADRs)                         | [docs/adr/README.md](docs/adr/README.md)               |
| Product MVP scope, personas & non-goals                      | [docs/PRD.md](docs/PRD.md)                             |
| System topology, API contracts, Realtime, i18n & coordinates | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)           |
| Postgres schema, Storage paths & RLS policies                | [docs/DATABASE_SCHEMA.md](docs/DATABASE_SCHEMA.md)     |
| Dual-actor security, rate limits & permission matrix         | [docs/SECURITY_AND_AUTH.md](docs/SECURITY_AND_AUTH.md) |
| Design system, canvas, slider & mobile layout                | [docs/UI_UX_GUIDELINES.md](docs/UI_UX_GUIDELINES.md)   |
| Screen inventory, modals, overlays & UX edge cases           | [docs/SCREENS.md](docs/SCREENS.md)                     |
| Visual identity, SVG logos & copy tone                       | [docs/BRANDING.md](docs/BRANDING.md)                   |
| Release history & versions (`SemVer`)                        | [CHANGELOG.md](CHANGELOG.md)                           |
