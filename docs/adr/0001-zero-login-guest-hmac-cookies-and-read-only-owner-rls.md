# ADR 0001: Zero-Login Guest HMAC Cookies & Read-Only Owner RLS

**Status:** Accepted

## Context

SignOff membutuhkan dua peran berkolaborasi di kanvas yang sama:

1. **Desainer (`owner`):** punya akun penuh via Supabase Auth.
2. **Klien (`client`):** penerima link `/r/[token]` lewat WhatsApp yang **tidak boleh dipaksa mendaftar atau login** (gesekan onboarding menghambat review klien).

Jika menulis dari sisi klien langsung ke Supabase menggunakan `anon` key, kita terpaksa membuka policy RLS `anon` untuk `INSERT`/`UPDATE`/`DELETE` yang berisiko disalahgunakan untuk membaca proyek lain atau memalsukan role. Di sisi lain, pada skema awal (`001_initial_schema.sql`), policy `FOR ALL` untuk owner juga memungkinkan pemilik proyek menggunakan JWT-nya sendiri guna menulis langsung ke Postgres/Storage — misalnya memalsukan `approval_method = 'client_link'`, membuat pin mengatasnamakan `client`, atau mengganti file gambar setelah versi di-ACC.

## Decision

1. **Seluruh mutasi (baik oleh `client` maupun `owner`) wajib melalui Next.js Route Handlers** (`src/app/api/**`) memakai server-only admin client (`src/lib/supabase/admin.ts`) setelah melewati `getReviewActor()` (`src/lib/security/actor.ts`) atau `requireOwnerProject()` (`src/lib/supabase/http.ts`), serta policy guard di `src/lib/future/revision-policy.ts`.
2. **Sesi klien tamu memakai cookie `HttpOnly` bertanda tangan HMAC-SHA256** (`signoff_guest_${projectId}`, ditandatangani dengan `jose` dan `GUEST_SESSION_SECRET`, masa aktif 7 hari) yang berisi `{ projectId, shareToken, guestId, guestName, role: 'client' }`. Rotasi `share_token` otomatis menggugurkan seluruh cookie tamu lama.
3. **Owner RLS diperketat menjadi read-only (`FOR SELECT` saja)** di `supabase/migrations/002_owner_read_only_rls.sql` untuk 7 tabel (`profiles`, `projects`, `design_versions`, `design_frames`, `pins`, `pin_comments`, `project_activity`) dan bucket `storage.objects`. Tabel `join_attempts` tetap tanpa policy publik sama sekali.

## Consequences

- **Positif:** `author_role`, `author_name`, `author_session_id`, dan `approval_method` selalu diturunkan di server, bukan dari payload HTTP client. Baik tamu anonim maupun owner tidak bisa memalsukan jejak audit atau melewati kunci versi `approved` langsung ke Postgres.
- **Positif:** Verifikasi statis di `src/__tests__/rls-migration-invariants.test.ts` menjaga agar policy tulis owner/anon tidak pernah terbuka kembali secara tidak sengaja.
- **Trade-off:** Setiap fitur baru yang memodifikasi data wajib dibuatkan Route Handler dan dijalankan melalui server admin client; client browser (`src/lib/supabase/client.ts`) hanya dipakai untuk Supabase Auth (login/signup/reset) dan Realtime listener.
