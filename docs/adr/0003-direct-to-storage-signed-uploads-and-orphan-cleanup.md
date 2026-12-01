# ADR 0003: Direct-to-Storage Signed Uploads & Daily Orphan Cleanup

**Status:** Accepted

## Context

Desainer sering mengunggah mockup beresolusi tinggi (hingga 10 MB per frame dan hingga 30 frame dalam satu versi). Mengirim file biner langsung lewat Next.js API Route di Vercel Free Tier akan gagal menabrak batas ukuran request body serverless function (~4.5 MB). Selain itu, dengan `002_owner_read_only_rls.sql` yang melarang owner menulis langsung ke `storage.objects`, browser tetap perlu izin terbatas untuk mengunggah hanya ke path versi yang sah.

## Decision

1. **Alur Upload 2-Tahap (`src/lib/upload/upload-client.ts`):**
   - **Langkah 1 (`POST /api/projects/[id]/versions/upload-urls`):** Server memvalidasi kepemilikan, status arsip, serta rencana metadata file (`<= 30` file, MIME `image/png | image/jpeg | image/webp`, `<= 10 MB`), menghasilkan `versionId` UUID dan `frameId` UUID, lalu menerbitkan signed upload URL ke path tetap `projects/{projectId}/versions/{versionId}/{frameId}.{ext}`. Belum ada baris database yang ditulis.
   - **Browser Direct Upload:** Browser mengunggah file langsung ke Supabase Storage via `uploadToSignedUrl` (melewati batas payload Vercel 4.5 MB).
   - **Langkah 2 (`POST /api/projects/[id]/versions`):** Setelah seluruh file terunggah, server memeriksa eksistensi & ukuran tiap objek, mengunduh 16 byte pertama tiap objek untuk memverifikasi _magic bytes_ asli PNG/JPEG/WebP (`sniffImageMime` di `src/lib/upload/design-upload.ts`) — bukan sekadar ekstensi nama file — lalu mencatat baris `design_versions` + `design_frames` (dengan rollback Storage & DB jika ada kegagalan atau `frameId` duplikat).
2. **Pembersihan Upload Yatim (`src/lib/upload/orphan-cleanup.ts` & `vercel.json`):**
   - Jika desainer menutup tab di tengah upload atau Langkah 2 gagal sebagian, file tersisa di Storage tanpa baris `design_versions`.
   - Vercel Cron (`0 19 * * *` di `vercel.json`) memanggil `GET /api/cron/cleanup-uploads` dengan header `Authorization: Bearer $CRON_SECRET` (`crypto.timingSafeEqual`, status `503` bila `CRON_SECRET` kosong). Job menghapus file di folder versi tanpa baris `design_versions` yang usianya `>= 24 jam` dalam batch 500 objek.

## Consequences

- **Positif:** Mendukung gambar 10 MB x 30 frame pada Vercel Free Tier tanpa menyentuh limit body 4.5 MB, tetap menjaga `storage.objects` tertutup dari upload sembarangan dan menolak file berbahaya (mis. HTML/SVG disamarkan sebagai `.png`).
- **Positif:** Kuota Storage 1 GB Supabase Free Tier terlindungi dari file yatim.
- **Konsekuensi operasional:** `CRON_SECRET` wajib terpasang di Vercel Environment Variables agar endpoint cleanup aktif dan tidak mengembalikan `503`.
