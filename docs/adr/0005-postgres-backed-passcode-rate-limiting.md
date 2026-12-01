# ADR 0005: Postgres-Backed Passcode & Guest Rate Limiting

**Status:** Accepted

## Context

Proyek opsional yang dilindungi passcode 4-digit hanya memiliki 10.000 kombinasi (`0000`–`9999`), sehingga proteksi _brute-force_ pada `POST /api/review/[token]/join` bersifat wajib. Karena aplikasi berjalan di Vercel Serverless Functions yang tidak berbagi memori antar instance dan arsitektur MVP harus tetap bertahan di **Free Tier ($0)** tanpa menambah layanan eksternal seperti Redis/Upstash, pendekatan _in-memory rate limiter_ tidak efektif dan layanan Redis berbayar dihindari.

## Decision

1. **Tabel `join_attempts` di Postgres (`supabase/migrations/001_initial_schema.sql`):**
   - Menyimpan ledger percobaan masuk dengan `project_id`, `ip_hash` (SHA-256 IP + `IP_HASH_SECRET` — IP mentah tidak pernah disimpan), `success`, dan `attempted_at` dengan index `(project_id, ip_hash, attempted_at)`.
   - IP diambil secara berurutan dari header terpercaya platform (`x-vercel-forwarded-for`, `x-real-ip`) sebelum `x-forwarded-for`.
2. **Urutan Atomik "Insert Failed Row First, Then Count" (`src/app/api/review/[token]/join/route.ts`):**
   - Setiap percobaan passcode pertama-tama **menyisipkan** baris berstatus `success = false`, lalu menghitung jumlah kegagalan dalam 15 menit terakhir (> 5 gagal per `project_id + ip_hash`, atau > 50 gagal lintas IP untuk satu proyek guna menahan tebakan terdistribusi).
   - Jika melampaui batas, server langsung mengembalikan `429` **tanpa** menjalankan verifikasi hash `scryptSync`. Jika passcode benar dan di bawah batas, baris tersebut diperbarui menjadi `success = true`.
3. **Pembatasan Spam Feedback Tamu (`src/lib/security/input-limits.ts`):**
   - Menahan tamu di `POST .../pins` dan `POST .../comments` maksimal `20` penulisan per menit (`assertGuestNotFlooding` menghitung baris terbaru di `pins` + `pin_comments` -> `429`), dan membatasi panjang komentar `2.000` karakter.

## Consequences

- **Positif:** Tetap berjalan $0 di Vercel + Supabase Free Tier dan tahan _parallel burst bypass_ (10 request serentak tidak semuanya melihat hitungan "0 gagal").
- **Positif:** Tidak ada alamat IP mentah pengguna yang tersimpan di database.
- **Trade-off:** Setiap percobaan `/join` dengan passcode memakan 1–2 query Postgres kecil, yang terindeks dan aman untuk skala review desain.
