# Architecture Decision Records (ADR) — SignOff

Folder ini mendokumentasikan keputusan arsitektur inti di **SignOff**: konteks masalah yang dihadapi, keputusan yang diambil, alternatif yang ditolak, dan konsekuensi teknisnya bagi developer yang merawat atau memperluas codebase.

---

## Indeks ADR

| No.                                                                   | Judul                                                        | Status   | Area                          |
| --------------------------------------------------------------------- | ------------------------------------------------------------ | -------- | ----------------------------- |
| [0001](0001-zero-login-guest-hmac-cookies-and-read-only-owner-rls.md) | Zero-Login Guest Cookies & Read-Only Owner RLS               | Accepted | Security, Auth & Database     |
| [0002](0002-signal-only-realtime-broadcast-and-refetch.md)            | Signal-Only Realtime Broadcast & Authoritative Refetch       | Accepted | Realtime & State Sync         |
| [0003](0003-direct-to-storage-signed-uploads-and-orphan-cleanup.md)   | Direct-to-Storage Signed Uploads & Daily Orphan Cleanup      | Accepted | Storage, Vercel Limits & Cron |
| [0004](0004-normalized-coordinates-and-atomic-pin-numbering.md)       | Normalized Canvas Coordinates & Atomic `create_pin(...)`     | Accepted | Canvas Math & Concurrency     |
| [0005](0005-postgres-backed-passcode-rate-limiting.md)                | Postgres-Backed Passcode & Guest Rate Limiting               | Accepted | Abuse Protection & Free Tier  |
| [0006](0006-draft-pin-batching-and-clean-version-canvas.md)           | Client Draft Pin Batching & Clean Version Canvas Rule        | Accepted | Product Workflow & UX         |
| [0007](0007-static-landing-code-splitting-and-centralized-seo.md)     | Static Landing Isolation, Dynamic Overlays & Centralized SEO | Accepted | Web Performance & SEO         |
| [0008](0008-static-shells-and-lazy-supabase-sdk.md)                   | Static Page Shells & Lazy-Loaded Supabase Browser SDK        | Accepted | Web Performance               |
| [0009](0009-crawlable-noindex-for-private-pages.md)                   | Private Pages Stay Crawlable but Always `noindex`            | Accepted | SEO & Privacy                 |

---

## Kapan Harus Membuat ADR Baru?

Tambahkan file `NNNN-slug-singkat.md` baru sebelum mengubah salah satu batasan di [AGENTS.md](../../AGENTS.md), mengganti strategi auth/storage/realtime, menambah tabel baru di `supabase/migrations/`, atau memulai implementasi fitur Phase 2–4 ([FUTURE_ROADMAP.md](../FUTURE_ROADMAP.md)). Format standar setiap ADR:

- **Status** (`Proposed` | `Accepted` | `Superseded by NNNN`)
- **Context** (kendala produk, biaya/free tier, atau ancaman keamanan)
- **Decision** (pilihan yang diambil & file kunci terkait)
- **Consequences** (keuntungan, trade-off, dan aturan yang harus dijaga developer)
