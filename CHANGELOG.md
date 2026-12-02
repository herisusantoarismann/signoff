# Changelog — SignOff

Semua perubahan signifikan pada proyek ini dicatat di berkas ini.  
Format mengacu pada [Keep a Changelog](https://keepachangelog.com/id/1.0.0/) dan penomoran versi memakai [Semantic Versioning](https://semver.org/).

---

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

[1.0.0]: https://github.com/herisusantoarismann/signoff/releases/tag/v1.0.0
