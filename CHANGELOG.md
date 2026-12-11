# Changelog — SignOff

Semua perubahan signifikan pada proyek ini dicatat di berkas ini.  
Format mengacu pada [Keep a Changelog](https://keepachangelog.com/id/1.0.0/) dan penomoran versi memakai [Semantic Versioning](https://semver.org/).

---

## [1.3.0] — 2026-12-11

Agency Scale, Client Portal & Zero-Escrow Payments release, adding studio team roles with internal-only notes, custom white-label branding, persistent client portals, and direct Two-Track zero-escrow payment workflows.

### Added

- **Team Workspaces, Roles & Internal-Only Notes:** Studio team invitations and role enforcement (`owner`, `designer`, `reviewer`) via `team_members`, [`/api/team`](src/app/api/team/route.ts), and lazy [`TeamMembersCard`](src/components/molecules/TeamMembersCard.tsx), plus private `internal_team` pins & comments isolated from guest `/r/[token]` responses, Realtime broadcasts, and `/demo` client tabs.
- **Custom White-Label Branding:** Per-studio logo uploads (`branding/{ownerId}/logo.{ext}`), `#RRGGBB` accent color theming, optional `custom_domain`, and `hide_signoff_badge` toggle managed via [`white-label.ts`](src/lib/branding/white-label.ts), [`/api/account/branding`](src/app/api/account/branding/route.ts), and [`WhiteLabelBrandingCard`](src/components/molecules/WhiteLabelBrandingCard.tsx) applied across `/r/[token]` and `/c/[clientToken]`.
- **Persistent Client Portal (`/c/[clientToken]`):** Dedicated read-only multi-project portal backed by `clients` & `projects.client_id`, [`/api/clients`](src/app/api/clients/route.ts), [`/api/portal/[clientToken]`](src/app/api/portal/%5BclientToken%5D/route.ts), [`ClientsPortalCard`](src/components/molecules/ClientsPortalCard.tsx), and [`/c/[clientToken]`](src/app/c/%5BclientToken%5D/page.tsx).
- **Two-Track Zero-Escrow Payments:** AES-256-GCM encrypted Track 1 BYO payment gateway configs (`midtrans`, `xendit`, `mayar`, `stripe` with cryptographic webhooks at [`/api/webhooks/payments/[configId]`](src/app/api/webhooks/payments/%5BconfigId%5D/route.ts)) and Track 2 manual bank transfer / e-wallet / static QRIS proof uploads (`design-assets`), managed via [`gateway-server.ts`](src/lib/payments/gateway-server.ts), [`/api/payment-configs`](src/app/api/payment-configs/route.ts), [`/api/projects/[id]/invoices`](src/app/api/projects/%5Bid%5D/invoices/route.ts), [`PaymentConfigsCard`](src/components/molecules/PaymentConfigsCard.tsx), and [`PaymentPanelModal`](src/components/molecules/PaymentPanelModal.tsx) with instant notifications & Realtime `invoice_updated` sync.
- **Database Migration `006`:** Added [`006_agency_scale_and_payments.sql`](supabase/migrations/006_agency_scale_and_payments.sql) adding `team_members`, `clients`, `owner_payment_configs`, `payment_invoices`, branding & portal columns, 15-argument `create_pin(..., p_visibility)`, and team/payment activity events.

### Changed & Fixed

- **Naming & Documentation Hygiene:** Standardized migration filenames (`004_collab_fix_and_locale.sql`, `005_workflow_and_media.sql`, `006_agency_scale_and_payments.sql`), feature-based test suite filenames, docs, and architecture guides; retired `FUTURE_ROADMAP.md`.
- **Test Coverage & Guardrails:** Added server-only ESLint boundary for `gateway-server.ts` and expanded automated suite to `51` Vitest files with `660` passing unit, component, page, security, and migration tests.

## [1.2.0] — 2026-12-08

Phase 3 release (**Workflow Automation & Multi-Format Media**), adding browser-rendered multi-page PDF proofing, A/B concept voting, Chrome Extension capture with console telemetry, two-way Web Push & Gmail SMTP notifications, HTML5 video timecode pinning, voice-note replies, and developer task exports.

### Added

- **Multi-Page PDF Proofing (Phase 3.1):** Client-side PDF rasterization via `pdfjs-dist` + cached static worker ([`pdf-pages.ts`](src/lib/upload/pdf-pages.ts), [`next.config.ts`](next.config.ts)) supporting `media_type = 'pdf_page'` frames with page indicators inside [`VersionUploadModal`](src/components/molecules/VersionUploadModal.tsx), [`ReviewWorkspace`](src/components/templates/ReviewWorkspace.tsx), and `/demo`.
- **A/B Concept Vote Mode (Phase 3.2):** `concept_votes` ledger and `design_versions.version_mode` (`'standard' | 'concept_vote'`) with `winning_frame_id` selection via [`ConceptVoteBoard`](src/components/organisms/ConceptVoteBoard.tsx), [`concept-vote`](src/app/api/review/%5Btoken%5D/versions/%5BversionId%5D/concept-vote/route.ts), and [`select-winner`](src/app/api/projects/%5Bid%5D/versions/%5BversionId%5D/select-winner/route.ts).
- **Chrome Extension Capture + Telemetry (Phase 3.3):** SHA-256 hashed Bearer tokens (`owner_api_tokens`, [`extension-tokens.ts`](src/lib/security/extension-tokens.ts)), [`/api/extension/tokens`](src/app/api/extension/tokens/route.ts), [`/api/extension/capture`](src/app/api/extension/capture/route.ts), lazy [`ExtensionTokenCard`](src/components/molecules/ExtensionTokenCard.tsx) in `/settings`, and MV3 browser extension under [`extension/`](extension/README.md).
- **Two-Way HP & Laptop Notifications (Phase 3.4):** Service Worker Web Push ([`sw.js`](public/sw.js), VAPID keys) + zero-domain Gmail/SMTP email fallback (`nodemailer`), instant milestone dispatch vs. 4-minute batched digest queue (`notification_jobs`, [`dispatch.ts`](src/lib/notifications/dispatch.ts)), [`/api/cron/flush-notifications`](src/app/api/cron/flush-notifications/route.ts), and iOS/WhatsApp WebView hints in [`NotificationOptInBar`](src/components/molecules/NotificationOptInBar.tsx).
- **HTML5 Video Timecode Pinning (Phase 3.5):** Magic-byte validated `MP4/WebM` uploads ([`design-upload.ts`](src/lib/upload/design-upload.ts)), [`timecode.ts`](src/lib/canvas/timecode.ts), 14-arg `create_pin(..., p_timestamp_ms)` RPC, automatic video pause/seek on pin interaction in [`DesignCanvas`](src/components/organisms/DesignCanvas.tsx), and `@ m:ss` badges in [`ThreadSidebar`](src/components/organisms/ThreadSidebar.tsx).
- **Voice-Note Comments (Phase 3.6):** Audio recording (`<= 60s` WebM/Ogg/M4A via [`VoiceRecorderButton`](src/components/molecules/VoiceRecorderButton.tsx)), magic-byte verified direct Storage uploads ([`audio-upload-url`](src/app/api/review/%5Btoken%5D/audio-upload-url/route.ts)), signed playback URLs on `pin_comments`, and standalone `/demo` playback parity.
- **Developer Task Export (Phase 3.7):** Server-only AES-256-GCM integration token encryption ([`token-cipher.ts`](src/lib/security/token-cipher.ts)), [`/api/integrations`](src/app/api/integrations/route.ts), [`IntegrationsCard`](src/components/molecules/IntegrationsCard.tsx), formula-safe CSV/Markdown checklists & client-side PNG area crop ([`task-export.ts`](src/lib/export/task-export.ts)), plus 1-click issue/card push to GitHub, Linear, and Trello ([`export-tasks`](src/app/api/projects/%5Bid%5D/export-tasks/route.ts), [`ExportTasksModal`](src/components/molecules/ExportTasksModal.tsx)).
- **Database Migration `005`:** Added [`005_workflow_and_media.sql`](supabase/migrations/005_workflow_and_media.sql) updating tables, SELECT-only owner RLS policies, 14-argument `create_pin`, activity constraints, and `design-assets` Storage bucket MIME allowlist (`video/mp4`, `video/webm`, `audio/*`).

### Changed & Fixed

- **Documentation:** Updated [`ARCHITECTURE.md`](docs/ARCHITECTURE.md), [`DATABASE_SCHEMA.md`](docs/DATABASE_SCHEMA.md), [`DEPLOYMENT.md`](docs/DEPLOYMENT.md), and [`.env.example`](.env.example) with workflow, notification, and zero-domain Gmail SMTP setup.
- **Test Coverage:** Expanded automated suite to `47` Vitest files with `645` passing unit, component, page, security, and migration tests.

## [1.1.0] — 2026-12-07

Phase 2 release (**Revision Control, Paid Change Orders, Proof of Completion & Bilingual Experience**), adding contractual scope guardrails, team collaboration tools, studio insights, smart bilingual localization, bilingual SEO, and unified English developer docs.

### Added

- **Contract Revision Quota Guard (Phase 2.1):** Per-project contract scope (`contractValueIdr`, `includedRevisionRounds`) configured via [`ContractConfigFields`](src/components/molecules/ContractConfigFields.tsx), displayed cleanly in [`ContractQuotaBadge`](src/components/atoms/ContractQuotaBadge.tsx), and enforced atomically in [`contract-quota.ts`](src/lib/future/contract-quota.ts) and [`revision-policy.ts`](src/lib/future/revision-policy.ts) (`409 REVISION_QUOTA_EXCEEDED`).
- **Paid Change Orders & Scope Control (Phase 2.2):** Schema [`003_change_orders.sql`](supabase/migrations/003_change_orders.sql), [`ScopeBadge`](src/components/atoms/ScopeBadge.tsx), [`ChangeOrderModal`](src/components/molecules/ChangeOrderModal.tsx), [`ChangeOrderBanner`](src/components/molecules/ChangeOrderBanner.tsx), and atomic endpoints [`POST /api/projects/[id]/change-orders`](src/app/api/projects/%5Bid%5D/change-orders/route.ts) and [`POST /api/review/[token]/change-orders/[changeOrderId]/respond`](src/app/api/review/%5Btoken%5D/change-orders/%5BchangeOrderId%5D/respond/route.ts).
- **Collaboration & Final Approver Lock (Phase 2.3):** Schema [`004_collab_fix_and_locale.sql`](supabase/migrations/004_collab_fix_and_locale.sql), drag-and-filter [`KanbanBoard`](src/components/organisms/KanbanBoard.tsx) view toggle, `+1` [`UpvoteButton`](src/components/atoms/UpvoteButton.tsx) ([`vote`](src/app/api/review/%5Btoken%5D/pins/%5BpinId%5D/vote/route.ts)), and `final_approver_name` enforcement on version sign-off (`403 DESIGNATED_APPROVER_ONLY`).
- **Proof of Completion & Pixel Visual Diff (Phase 2.4 & 2.6):** Printable PDF **Sign-Off Certificate & Revision Report** modal ([`SignOffCertificateModal`](src/components/molecules/SignOffCertificateModal.tsx)), client Fix Confirmation on resolved ghost pins (`Sudah OK` / `Belum` via [`verify-fix`](src/app/api/review/%5Btoken%5D/pins/%5BpinId%5D/verify-fix/route.ts)), and pixel diff engine ([`image-diff.ts`](src/lib/canvas/image-diff.ts)) integrated into [`BeforeAfterSlider`](src/components/organisms/BeforeAfterSlider.tsx).
- **Studio Business & Revision Analytics (Phase 2.5):** Protected [`/analytics`](src/app/analytics/page.tsx) dashboard backed by [`GET /api/analytics`](src/app/api/analytics/route.ts) and Postgres view `owner_project_analytics` (`v1 -> ACC` turnaround time, average rounds, out-of-scope ratio, category breakdown, and contract + addendum totals).
- **Bilingual ID/EN UX, Smart Detection & Auth Emails (Phase 2.7):** Dictionaries & error localization (`src/lib/i18n/`), [`LocaleProvider`](src/components/providers/LocaleProvider.tsx) (`localStorage` + `signoff_locale` cookie + cross-tab sync), Edge Geo-IP + `Accept-Language` middleware ([`src/middleware.ts`](src/middleware.ts)) preserving static `○` shells, timezone + browser fallback, per-project `locale` selector, and bilingual Supabase Auth HTML email templates ([`supabase/templates/`](supabase/templates/README.md)) with clean English subjects.
- **Bilingual SEO & Localized Review Previews:** `hreflang` alternates (`id`, `en`, `x-default`), bilingual JSON-LD (`inLanguage: ["id", "en"]`, `IDR`/`USD` offers), and bilingual `sitemap.xml` in [`src/lib/seo/site.ts`](src/lib/seo/site.ts), plus `project.locale`-aware WhatsApp/OG metadata and `1200×630` PNG cards in [`src/app/r/[token]/opengraph-image.tsx`](src/app/r/%5Btoken%5D/opengraph-image.tsx).

### Changed & Fixed

- **Documentation:** Translated root README, contribution guidelines, coding rules, testing guide, PR template, and ADRs (`0001`–`0009`) to unified English while documenting all Phase 2 & i18n/SEO systems.
- **Timer Cleanup:** Fixed unmount cleanup for toast auto-dismissal timers in [`ToastProvider.tsx`](src/components/providers/ToastProvider.tsx).
- **Test Coverage:** Expanded suite cleanly from `551` to `619` passing tests across `40` Vitest files.

## [1.0.0] — 2026-12-02

Rilis perdana **SignOff MVP** (_Visual Review & Revision Control Built for Clean Client Sign-Off_).

### Ditambahkan

- **Landing, Demo Mandiri & Legal:** Halaman utama statis [`/`](src/app/page.tsx) dengan JSON-LD (`WebSite` + `SoftwareApplication`), sandbox interaktif offline-ready [`/demo`](src/app/demo/page.tsx) tersinkron antar tab lewat `BroadcastChannel('signoff-demo')`, serta halaman [`/privasi`](src/app/privasi/page.tsx).
- **Auth & Workspace Desainer:** Halaman [`/login`](src/app/login/page.tsx) (Email/Password, Magic Link, Lupa Password), [`/auth/callback`](src/app/auth/callback/route.ts) dengan sanitasi redirect, [`/reset-password`](src/app/reset-password/page.tsx), [`/dashboard`](src/app/dashboard/page.tsx) (filter status, pencarian, arsip, hapus permanen), workspace [`/projects/[id]`](src/app/projects/[id]/page.tsx), serta [`/settings`](src/app/settings/page.tsx) (profil studio & hapus akun permanen).
- **Ruang Review Klien Tanpa Login (`/r/[token]`):** Gerbang nama & passcode opsional 4 digit, penempatan pin titik & kotak area ternormalisasi `[0.0, 1.0]`, mode draft pribadi (`submitted_at IS NULL`) dengan kirim massal, balasan thread, edit/soft-delete komentar, overlay `"Intip Pin v1"`, slider **Before/After** (`v1` vs `v2`), serta deep-link `?frame=...&pin=...`.
- **Persetujuan Final Terkunci & Bukti WhatsApp:** Dialog ACC klien (`POST /api/review/[token]/versions/[versionId]/approve`), pencatatan ACC eksternal desainer (`record-approval`), blok segel [`SignOffSeal`](src/components/molecules/SignOffSeal.tsx) (`409 Conflict` untuk mutasi pasca-ACC), ringkasan pin WhatsApp, tombol 1-klik **Bagikan via WhatsApp** & **Kirim ke WA**, serta kartu preview OpenGraph `1200×630` dinamis per link [`/r/[token]/opengraph-image`](src/app/r/[token]/opengraph-image.tsx).
- **Upload Direct-to-Storage & Cleanup Harian:** Alur upload 2-tahap ([`upload-urls`](src/app/api/projects/[id]/versions/upload-urls/route.ts) -> Storage -> [`POST /versions`](src/app/api/projects/[id]/versions/route.ts)) hingga 30 frame x 10 MB dengan validasi _magic bytes_ PNG/JPEG/WebP, thumbnail `.thumb.webp`, dan cron harian [`/api/cron/cleanup-uploads`](src/app/api/cron/cleanup-uploads/route.ts) ([`vercel.json`](vercel.json)) berproteksi `CRON_SECRET`.
- **Database, Keamanan & Realtime:** Migrasi berurutan [`001_initial_schema.sql`](supabase/migrations/001_initial_schema.sql) (8 tabel, RPC atomik `create_pin(...)`, bucket private `design-assets`, `join_attempts` rate limit) dan [`002_owner_read_only_rls.sql`](supabase/migrations/002_owner_read_only_rls.sql) (owner RLS read-only), sesi tamu HMAC-SHA256 `HttpOnly` (`jose`), pembatasan spam tamu, serta Realtime Broadcast berbasis sinyal refetch ([`useReviewRealtime`](src/lib/supabase/use-review-realtime.ts)).
- **SEO, Performa, Observabilitas & Dokumentasi:** Centralized SEO [`src/lib/seo/`](src/lib/seo/index.ts) (`sitemap.ts`, `robots.ts`, `manifest.ts`, `opengraph-image.tsx`), code-splitting dialog berat via `next/dynamic`, instrumentation hook [`src/instrumentation.ts`](src/instrumentation.ts), template email Bahasa Indonesia [`supabase/templates/`](supabase/templates/README.md), serta [README.md](README.md), [CONTRIBUTING.md](CONTRIBUTING.md), [docs/CODING_RULES.md](docs/CODING_RULES.md), [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md), dan [ADR 0001–0009](docs/adr/README.md).
- **Kualitas & Pengujian Otomatis:** Pipeline CI GitHub Actions + Husky (`lint-staged`, Commitlint ringan), unit & integration tests Vitest (`551/551` tests), dan E2E Playwright (`e2e/`).

[1.3.0]: https://github.com/herisusantoarismann/signoff/compare/v1.2.0...v1.3.0
[1.2.0]: https://github.com/herisusantoarismann/signoff/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/herisusantoarismann/signoff/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/herisusantoarismann/signoff/releases/tag/v1.0.0
