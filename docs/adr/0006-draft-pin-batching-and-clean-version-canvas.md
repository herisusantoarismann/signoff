# ADR 0006: Client Draft Pin Batching & Clean Version Canvas Rule

**Status:** Accepted

## Context

Dalam review desain lewat link, klien sering menaruh satu pin, langsung berpikir ulang, memindahkannya ke bagian lain, lalu menambah 4–5 catatan lagi sebelum selesai meninjau. Jika setiap pin klien langsung tayang ke desainer dan memicu notifikasi/badge per ketukan, desainer mendapat kebisingan notifikasi sementara klien belum selesai mengecek seluruh halaman. Di samping itu, saat desainer mengunggah versi baru (`v2`), membawa otomatis seluruh pin `v1` ke atas kanvas `v2` (yang layout-nya kemungkinan berubah) akan membuat pin tertumpuk di koordinat yang tidak lagi relevan.

## Decision

1. **Batching Draft Pin untuk Klien (`submitted_at`):**
   - Pin yang dibuat `client` via `POST /api/review/[token]/pins` disimpan dengan `submitted_at = NULL`, hanya terlihat oleh pembuatnya (`author_session_id = guestId`), **tidak** dihitung di badge `"baru"` dashboard, **tidak** masuk ringkasan WhatsApp, dan **tidak** dipancarkan ke Realtime Broadcast.
   - Setelah selesai menandai, klien menekan `"Kirim Semua Feedback"` (`POST /api/review/[token]/pins/submit`) untuk mengisi `submitted_at = now()`, mencatat satu event `feedback_submitted`, dan memancarkan broadcast ke owner.
   - Pin yang dibuat oleh `owner` langsung terbit (`submitted_at = now()`) tanpa mode draft.
2. **Aturan Kanvas Bersih per Versi + Ghost Overlay `"Intip Pin v1"`:**
   - Versi baru (`v2`, `v3`, ...) selalu dimulai dengan kanvas bersih; pin versi lama tetap melekat di `frame_id` versi asalnya.
   - Untuk memeriksa apakah catatan versi sebelumnya sudah beres, pengguna dapat menyalakan toggle **"Intip Pin v1"** di [DesignCanvas.tsx](../../src/components/organisms/DesignCanvas.tsx) yang menampilkan pin versi sebelumnya dengan judul frame cocok sebagai overlay non-interaktif (ghost pins).
3. **Policy Guard Terpusat (`src/lib/future/revision-policy.ts`):**
   - Semua mutasi review dan penandaan versi melewati `assertCanCreatePin()` / `assertCanMutateReview()` yang menolak perubahan pada versi `approved` atau proyek `archived` (`409`), sekaligus menyiapkan titik perluasan untuk kuota revisi Phase 2.

## Consequences

- **Positif:** Feedback klien jauh lebih terstruktur dalam satu pengiriman bermakna, privasi catatan setengah jadi terjaga, dan `v2` tidak penuh pin kedaluwarsa yang bergeser posisi.
- **Trade-off:** Klien perlu satu klik ekstra pada CTA sticky `"Kirim Semua Feedback"` (yang sudah ditangani juga di `ApprovalDialog` jika masih ada draft saat hendak ACC).
