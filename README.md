# SignOff

> **Visual Review & Revision Control Built for Clean Client Sign-Off.**  
> Kirim satu link review ke klien lewat WhatsApp. Klien menaruh pin revisi langsung di atas desain tanpa daftar akun, desainer mengunggah versi baru (`v1` -> `v2` + Before/After slider), dan setiap ronde berakhir dengan penguncian ACC final yang tercatat.

---

## Mengapa SignOff Dibangun

Feedback desain lewat chat sering pecah ("yang kiri geser dikit", versi desain tertukar, dan persetujuan final tidak pernah terdokumentasi resmi). SignOff mengganti alur tersebut dengan satu alur deterministik:

1. **Owner Upload & Share:** Desainer login, membuat proyek, mengunggah desain langsung ke private Supabase Storage (`v1`), lalu membagikan link `/r/[token]` (opsional 4-digit passcode).
2. **Zero-Login Client Review:** Klien membuka link tanpa membuat akun, menempatkan pin titik atau area kotak (tersimpan sebagai **draft** pribadi terlebih dahulu), lalu menekan **"Kirim Semua Feedback"** agar seluruh catatan terkirim sekaligus.
3. **Revision & Clean Canvas:** Desainer membalas thread, mengubah status (`open` -> `in_progress` -> `resolved`), lalu mengunggah `v2` di atas kanvas bersih (`v1` pins tetap bisa diintip lewat toggle **Intip Pin v1** atau dibandingkan lewat **Before/After Slider**).
4. **Locked Sign-Off:** Saat klien menekan **Approve** (atau desainer mencatat ACC eksternal lewat **Catat ACC**), versi tersebut dikunci (`approved`, mutasi ditolak `409 Conflict`) dengan pernyataan ACC yang tersimpan dan siap disalin ke WhatsApp.

Untuk mencoba seluruh alur tanpa setup database, buka [`/demo`](/demo) (berjalan mandiri memakai `localStorage` + `BroadcastChannel('signoff-demo')`).

---

## Tech Stack

- **Framework:** Next.js 15 (App Router), React 19, TypeScript (strict), Tailwind CSS v4, `lucide-react`
- **Database, Auth, Storage, Realtime:** Supabase (PostgreSQL + RLS, Auth, Private Storage bucket `design-assets`, Realtime Broadcast & Presence)
- **Guest Auth & Crypto:** `jose` (HMAC-SHA256 `HttpOnly` guest cookies) + Node `crypto` (`scryptSync`, `timingSafeEqual`, `sha256`)
- **Testing & Hosting Target:** Vitest + `@testing-library/react`, Vercel (Free Tier) + Supabase (Free Tier)

---

## Quickstart Lokal

### Opsi A — Mode Demo Saja (Tanpa Env / Database)

```powershell
npm install
npm run dev
```

Buka `http://localhost:3000/demo` di dua tab berbeda untuk melihat sinkronisasi realtime antar peran klien dan desainer.

### Opsi B — Full Stack dengan Supabase

1. **Buat proyek Supabase** lalu jalankan file migrasi SQL secara **berurutan** di **Supabase Dashboard → SQL Editor**:
   1. [supabase/migrations/001_initial_schema.sql](supabase/migrations/001_initial_schema.sql) — 8 tabel, fungsi atomik `create_pin(...)`, dan bucket Storage private `design-assets`.
   2. [supabase/migrations/002_owner_read_only_rls.sql](supabase/migrations/002_owner_read_only_rls.sql) — mengubah policy pemilik menjadi read-only (`FOR SELECT` saja) sehingga seluruh penulisan wajib melewati Route Handler.
2. **Siapkan `.env.local`:** salin [.env.example](.env.example) menjadi `.env.local` dan isi semua variabel:
   - `NEXT_PUBLIC_SUPABASE_URL` (atau `SUPABASE_URL` yang otomatis di-bridge oleh [next.config.ts](next.config.ts))
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` _(server-only)_
   - `GUEST_SESSION_SECRET` _(minimal 32 karakter acak, server-only)_
   - `IP_HASH_SECRET` _(secret untuk hash IP di `join_attempts`, server-only)_
   - `CRON_SECRET` _(bearer token untuk cron `/api/cron/cleanup-uploads` di [vercel.json](vercel.json))_
3. **Konfigurasi Supabase Auth URLs:**
   Di **Authentication → URL Configuration**, tambahkan `http://localhost:3000/auth/callback` dan `http://localhost:3000/reset-password` ke **Redirect URLs** (untuk production, ubah **Site URL** ke domain production dan tambahkan callback domain production di **Redirect URLs**).
4. **Jalankan server & verifikasi:**

   ```powershell
   npm run dev
   npm run check     # typecheck + lint + format + unit test
   npm run build
   ```

   Mau ikut mengembangkan? Baca [CONTRIBUTING.md](CONTRIBUTING.md) dulu: alur branch, format commit, dan apa yang dicek otomatis oleh hook & CI.

---

## Struktur Repositori

```text
src/
├── app/                         # Next.js App Router Pages, Layouts, Metadata, & API Route Handlers
│   ├── api/
│   │   ├── account/             # GET/PATCH profil studio, DELETE akun + seluruh storage proyek
│   │   ├── cron/cleanup-uploads/# Job harian penghapus upload yatim (>24 jam) ber-CRON_SECRET
│   │   ├── projects/            # CRUD proyek owner, upload-urls, versions, frames, record-approval
│   │   └── review/[token]/      # Endpoint klien & owner (join gate, pins, submit, comments, approve)
│   ├── r/[token]/               # Ruang review klien tanpa login (+ layout.tsx metadata WhatsApp)
│   ├── projects/[id]/           # Workspace owner (realtime sync, share, upload, archive, delete)
│   ├── dashboard/               # Daftar proyek owner + filter status & pencarian
│   ├── demo/                    # Sandbox interaktif offline-ready
│   ├── opengraph-image.tsx      # OG cover 1200×630 statis
│   ├── robots.ts & sitemap.ts   # Aturan crawler & sitemap publik (/, /demo, /privasi)
│   ├── manifest.ts              # Web app manifest (nama, warna, ikon)
│   └── page.tsx                 # Landing page statis CDN-cached + JSON-LD
├── components/                  # Atomic Design (dependensi hanya boleh mengalir ke bawah)
│   ├── atoms/                   # StatusBadge, PresenceAvatars, ConnectionBanner, InlineError, LandingAuthLink
│   ├── molecules/               # Dialog/modal & panel (SharePanel, ApprovalDialog, SignOffSeal, VersionUploadModal, dll.)
│   ├── organisms/               # OwnerHeader, DesignCanvas, BeforeAfterSlider, ThreadSidebar
│   ├── templates/               # ReviewWorkspace (shell komposisi workspace utama)
│   └── providers/               # ToastProvider
└── lib/
    ├── canvas/                  # Normalisasi koordinat [0, 1] & de-overlap pin (coordinates.ts)
    ├── demo/                    # Store /demo berbasis localStorage + BroadcastChannel
    ├── domain/                  # Kontrak TypeScript inti
    ├── future/                  # Policy guard terpusat (revision-policy.ts) + hook Phase 2–4
    ├── security/                # getAuthenticatedOwner, getReviewActor, HMAC guest cookie, scrypt, rate-limit, redirect
    ├── seo/                     # Single source of truth metadata, canonical URL, sitemap, robots, JSON-LD
    ├── supabase/                # client (browser), server (SSR), admin (service-role server-only), realtime hook
    ├── upload/                  # Magic-byte sniffing, path validation, client direct upload, orphan cleanup
    └── utils/                   # Format tanggal Indonesia, ringkasan WhatsApp, auto release notes
supabase/migrations/             # Migrasi SQL berurutan (001, 002, ...)
```

---

## Invarian Arsitektur (Wajib Dijaga)

Aturan lengkap tersimpan di [AGENTS.md](AGENTS.md). Poin paling kritis sebelum mengubah kode:

1. **Jangan pernah mengimpor [src/lib/supabase/admin.ts](src/lib/supabase/admin.ts)** atau membaca `SUPABASE_SERVICE_ROLE_KEY` / `GUEST_SESSION_SECRET` / `CRON_SECRET` di Client Component.
2. **Jangan membuka RLS tulis anon atau owner langsung ke tabel/Storage.** Seluruh mutasi wajib lewat Route Handler yang memeriksa `getReviewActor()` / `requireOwnerProject()` dan policy guard di [src/lib/future/revision-policy.ts](src/lib/future/revision-policy.ts).
3. **Realtime hanya sebagai sinyal refetch.** Client tidak boleh mempercayai atau menerapkan payload event Broadcast langsung ke state (`useReviewRealtime` melakukan debounce 400 ms lalu refetch API).
4. **Koordinat hanya `[0.0, 1.0]` ternormalisasi** lewat [src/lib/canvas/coordinates.ts](src/lib/canvas/coordinates.ts), dan penomoran pin hanya lewat Postgres RPC `create_pin(...)`.
5. **Menjaga hierarki Atomic Design:** `atoms` -> `molecules` -> `organisms` -> `templates` -> `app/**/page.tsx` (lapisan bawah tidak boleh mengimpor lapisan atas).

---

## Peta Dokumentasi

| Topik                                                | Dokumen                                                |
| ---------------------------------------------------- | ------------------------------------------------------ |
| Aturan coding, style & standar test                  | [docs/CODING_RULES.md](docs/CODING_RULES.md)           |
| Alur kontribusi, commit, PR & otomasi                | [CONTRIBUTING.md](CONTRIBUTING.md)                     |
| Cara menulis test, helper & jebakan E2E              | [docs/TESTING.md](docs/TESTING.md)                     |
| Deploy Supabase/Vercel & smoke test                  | [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)               |
| Keputusan arsitektur (ADR)                           | [docs/adr/README.md](docs/adr/README.md)               |
| Scope produk MVP & non-goals                         | [docs/PRD.md](docs/PRD.md)                             |
| Topologi sistem, kontrak API, Realtime & koordinat   | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)           |
| Skema tabel Postgres, Storage & hook Phase 2–4       | [docs/DATABASE_SCHEMA.md](docs/DATABASE_SCHEMA.md)     |
| Model keamanan dual-actor, rate limit & matriks izin | [docs/SECURITY_AND_AUTH.md](docs/SECURITY_AND_AUTH.md) |
| Sistem desain, kanvas, slider & layout mobile        | [docs/UI_UX_GUIDELINES.md](docs/UI_UX_GUIDELINES.md)   |
| Daftar lengkap layar, modal, overlay & edge case UX  | [docs/SCREENS.md](docs/SCREENS.md)                     |
| Identitas visual, logo SVG & nada bahasa             | [docs/BRANDING.md](docs/BRANDING.md)                   |
| Peta pengembangan pasca-MVP                          | [docs/FUTURE_ROADMAP.md](docs/FUTURE_ROADMAP.md)       |
| Riwayat rilis & versi (`SemVer`)                     | [CHANGELOG.md](CHANGELOG.md)                           |
