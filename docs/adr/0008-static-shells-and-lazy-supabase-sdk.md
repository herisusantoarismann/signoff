# ADR 0008: Static Page Shells & Lazy-Loaded Supabase Browser SDK

**Status:** Accepted

## Context

Setelah [ADR 0007](0007-static-landing-code-splitting-and-centralized-seo.md), hasil `next build` masih menunjukkan hampir semua halaman (`/privasi`, `/demo`, `/login`, `/dashboard`, `/settings`) berstatus **dynamic** (`ƒ`). Penyebabnya [src/app/not-found.tsx](../../src/app/not-found.tsx) membaca cookie di server untuk menentukan tombol "Buka Dashboard". Di Next.js 15, boundary 404 root menjadi bagian dari pohon setiap route, sehingga satu panggilan `cookies()` di sana membuat seluruh halaman dirender ulang per request dan tidak bisa di-cache CDN.

Selain itu, SDK browser Supabase (`@supabase/ssr` + `@supabase/supabase-js`, ~70 kB) ikut di _First Load JS_ halaman owner dan link review klien, padahal hanya dibutuhkan untuk logout, update akun, upload, atau setelah halaman tampil (Realtime). Link review biasanya dibuka klien dari WhatsApp di HP dengan koneksi seluler.

## Decision

1. **Tidak ada API dinamis di boundary bersama.** `not-found.tsx` statis; status "sudah login" untuk UI diambil di browser oleh [NotFoundActions.tsx](../../src/components/molecules/NotFoundActions.tsx) lewat `hasSupabaseAuthCookie()` ([auth-cookie.ts](../../src/lib/supabase/auth-cookie.ts)), helper yang sama dengan `LandingAuthLink`. Ini hanya petunjuk tampilan; setiap request terproteksi tetap diverifikasi server.
2. **SDK Supabase di browser selalu di-load lazy** lewat `loadBrowserSupabaseClient()` ([client-lazy.ts](../../src/lib/supabase/client-lazy.ts)), yang memakai `import()` dinamis:
   - Login: SDK baru diunduh saat form dikirim, atau saat ada cookie sesi (untuk redirect user yang sudah login).
   - Realtime ([use-review-realtime.ts](../../src/lib/supabase/use-review-realtime.ts)): subscribe setelah SDK termuat; kalau komponen sudah unmount sebelum itu, subscribe dibatalkan.
   - Logout, settings, reset password, upload: SDK dimuat di dalam handler.

## Consequences

- **Positif:** `/`, `/privasi`, `/demo`, `/login`, `/dashboard`, `/settings`, `/reset-password` kini statis (`○`). First Load JS turun ~70 kB di halaman owner dan review: `/r/[token]` 202 → 133 kB, `/projects/[id]` 203 → 134 kB, `/dashboard` 185 → 116 kB.
- **Trade-off:** Realtime aktif beberapa ratus milidetik setelah halaman tampil. Ini aman karena data awal datang dari API dan setiap sinyal Realtime hanya memicu refetch ([ADR 0002](0002-signal-only-realtime-broadcast-and-refetch.md)).
- **Aturan yang dijaga:** kode client tidak mengimpor `@/lib/supabase/client` secara langsung, dan Server Component bersama (`layout.tsx`, `not-found.tsx`) tidak memanggil `cookies()` / `headers()`. Cek kolom `First Load JS` dan simbol `○`/`ƒ` di output `npm run build` setiap kali menambah halaman.
