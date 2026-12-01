# ADR 0007: Static Landing Isolation, Dynamic Overlays & Centralized SEO

**Status:** Accepted

## Context

Halaman utama `/` dan `/demo` adalah pintu masuk publik bagi calon pengguna dan mesin pencari, sedangkan `/r/[token]` dibagikan langsung melalui WhatsApp untuk klien. Memanggil `cookies()` / `getAuthenticatedOwner()` di Server Component `/` memaksa Vercel merender `/` sebagai fungsi dinamis pada setiap request, sementara mengimpor browser client `@supabase/supabase-js` di halaman publik menambahkan ~70 kB JavaScript ke _First Load JS_. Di sisi lain, dialog berat di ruang kerja (`BeforeAfterSlider`, `VersionUploadModal`, `SharePanel`, `ApprovalDialog`) tidak dibutuhkan sebelum pengguna mengetuk tombol pemicunya.

## Decision

1. **Landing Page `/` 100% Statis (`force-static`, ~107 kB First Load JS):**
   - [src/app/page.tsx](../../src/app/page.tsx) mengekspor `dynamic = "force-static"` tanpa membaca cookie di server, dan menggunakan atom ringan [LandingAuthLink.tsx](../../src/components/atoms/LandingAuthLink.tsx) (memeriksa cookie `sb-*-auth-token` di browser tanpa mengimpor SDK Supabase) agar CTA tetap berpindah ke `/dashboard` bagi desainer yang sudah masuk.
   - Gambar hero diberi dimensi eksplisit (`width`/`height`) dan `fetchPriority="high"` untuk mencegah CLS dan mempercepat LCP.
2. **Code-Splitting Overlay Workspace (`next/dynamic`):**
   - Overlay di [ReviewWorkspace.tsx](../../src/components/templates/ReviewWorkspace.tsx) dan [src/app/projects/[id]/page.tsx](../../src/app/projects/%5Bid%5D/page.tsx) dimuat secara malas (_on-demand_) dan hanya di-mount saat dialog terbuka.
3. **Single Source of Truth SEO (`src/lib/seo/`):**
   - Identitas situs, canonical URL, metadata publik vs `noindex`, builder `sitemap.xml`, `robots.txt`, dan JSON-LD (`WebSite` + `SoftwareApplication`) dipusatkan di [src/lib/seo/site.ts](../../src/lib/seo/site.ts).
   - Preview link WhatsApp klien ditangani Server Wrapper [src/app/r/[token]/layout.tsx](../../src/app/r/%5Btoken%5D/layout.tsx) melalui `buildReviewPageMetadata()` ([src/lib/seo/review-metadata.ts](../../src/lib/seo/review-metadata.ts)) yang hanya memaparkan judul proyek & `studio_name` (selalu `noindex`, tanpa membocorkan frame maupun status passcode).
   - Gambar OG statis `1200×630` di-generate saat build melalui [src/app/opengraph-image.tsx](../../src/app/opengraph-image.tsx), dan header `Cache-Control` aset `/brand/*` dan `/demo/*` dikonfigurasi di [next.config.ts](../../next.config.ts).

## Consequences

- **Positif:** `/` dan `/sitemap.xml` / `/robots.txt` / `/opengraph-image` disajikan statis dari CDN dengan latensi minimal, sementara JS awal ruang kerja review lebih ramping.
- **Konsekuensi:** Setiap penambahan rute publik baru yang ingin terindeks wajib didaftarkan di `buildSitemapEntries()` pada [src/lib/seo/site.ts](../../src/lib/seo/site.ts). Kebijakan robots untuk halaman privat diperbarui oleh [ADR 0009](0009-crawlable-noindex-for-private-pages.md), dan render statis halaman lain oleh [ADR 0008](0008-static-shells-and-lazy-supabase-sdk.md).
