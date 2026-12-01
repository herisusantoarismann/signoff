# ADR 0009: Private Pages Stay Crawlable but Always `noindex`

**Status:** Accepted

## Context

`robots.txt` sebelumnya memblokir (`Disallow`) `/r/`, `/dashboard`, `/projects/`, `/settings`, `/login`, dan `/reset-password`, sementara halaman-halaman itu juga memasang meta `noindex`. Kombinasi ini saling meniadakan: crawler yang dilarang mengambil sebuah halaman tidak pernah melihat `noindex`-nya. Akibatnya link review (`/r/<token>`) yang tersebar di tempat publik (forum, postingan) tetap bisa muncul di hasil pencarian sebagai URL kosong dengan judul dari teks link.

## Decision

1. `robots.txt` ([buildRobotsRules()](../../src/lib/seo/site.ts)) hanya memblokir endpoint yang tidak punya halaman: `/api/` dan `/auth/`.
2. Semua halaman privat mengirim dua sinyal:
   - meta `robots: { index: false, follow: false }` lewat metadata layout masing-masing;
   - header `X-Robots-Tag: noindex, nofollow` dari [next.config.ts](../../next.config.ts) (berlaku juga untuk `/api/*` dan `/auth/*`).
3. Halaman publik yang boleh diindeks (`/`, `/demo`, `/privasi`) memakai `buildPublicPageMetadata()` (canonical + OpenGraph) dan terdaftar di `sitemap.xml`.

## Consequences

- **Positif:** link review yang bocor ke publik tidak terindeks, dan halaman publik punya canonical yang jelas.
- **Keamanan:** crawler yang membuka `/r/<token>` hanya melihat layar join (judul proyek + nama studio), sama seperti siapa pun yang memegang link. Data review tetap dilindungi cookie tamu dan passcode ([ADR 0001](0001-zero-login-guest-hmac-cookies-and-read-only-owner-rls.md)).
- **Aturan yang dijaga:** jangan menambahkan halaman privat ke `disallow`. Halaman privat baru wajib ditambahkan ke daftar `X-Robots-Tag` di `next.config.ts` (dicek oleh `src/__tests__/seo-config.test.ts`).
