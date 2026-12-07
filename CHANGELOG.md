# Changelog — SignOff

Semua perubahan signifikan pada proyek ini dicatat di berkas ini.  
Format mengacu pada [Keep a Changelog](https://keepachangelog.com/id/1.0.0/) dan penomoran versi memakai [Semantic Versioning](https://semver.org/).

---

## [1.1.0] — 2026-12-07

Phase 2 release (**Revision Control, Paid Change Orders, Proof of Completion & Bilingual Experience**), adding contractual scope guardrails, team collaboration tools, studio insights, smart bilingual localization, bilingual SEO, and unified English developer docs.

### Added

- **Contract Revision Quota Guard (Phase 2.1):** Per-project contract scope (`contractValueIdr`, `includedRevisionRounds`) configured via [`ContractConfigFields`](src/components/molecules/ContractConfigFields.tsx), displayed cleanly in [`ContractQuotaBadge`](src/components/atoms/ContractQuotaBadge.tsx), and enforced atomically in [`contract-quota.ts`](src/lib/future/contract-quota.ts) and [`revision-policy.ts`](src/lib/future/revision-policy.ts) (`409 REVISION_QUOTA_EXCEEDED`).
- **Paid Change Orders & Scope Control (Phase 2.2):** Schema [`003_change_orders.sql`](supabase/migrations/003_change_orders.sql), [`ScopeBadge`](src/components/atoms/ScopeBadge.tsx), [`ChangeOrderModal`](src/components/molecules/ChangeOrderModal.tsx), [`ChangeOrderBanner`](src/components/molecules/ChangeOrderBanner.tsx), and atomic endpoints [`POST /api/projects/[id]/change-orders`](src/app/api/projects/%5Bid%5D/change-orders/route.ts) and [`POST /api/review/[token]/change-orders/[changeOrderId]/respond`](src/app/api/review/%5Btoken%5D/change-orders/%5BchangeOrderId%5D/respond/route.ts).
- **Collaboration & Final Approver Lock (Phase 2.3):** Schema [`004_phase2_collab_fix_and_locale.sql`](supabase/migrations/004_phase2_collab_fix_and_locale.sql), drag-and-filter [`KanbanBoard`](src/components/organisms/KanbanBoard.tsx) view toggle, `+1` [`UpvoteButton`](src/components/atoms/UpvoteButton.tsx) ([`vote`](src/app/api/review/%5Btoken%5D/pins/%5BpinId%5D/vote/route.ts)), and `final_approver_name` enforcement on version sign-off (`403 DESIGNATED_APPROVER_ONLY`).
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

[1.1.0]: https://github.com/herisusantoarismann/signoff/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/herisusantoarismann/signoff/releases/tag/v1.0.0
