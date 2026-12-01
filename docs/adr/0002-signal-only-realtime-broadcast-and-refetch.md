# ADR 0002: Signal-Only Realtime Broadcast & Authoritative Refetch

**Status:** Accepted

## Context

Owner dan klien harus melihat pin baru, balasan komentar, upload versi baru, dan status ACC secara _real-time_ di ruang kerja yang sama. Fitur bawaan Supabase `postgres_changes` mengevaluasi RLS `SELECT` per subscriber: karena klien tamu tidak memiliki sesi Supabase Auth (menggunakan cookie `HttpOnly` custom, lihat ADR 0001) dan pembacaan `anon` diblokir, `postgres_changes` tidak akan pernah mengirim update ke browser klien. Selain itu, channel Broadcast dengan topik yang diketahui pemegang `share_token` bersifat publik di lapisan transport sehingga secara teknis dapat dipalsukan oleh client mana pun yang memegang token.

## Decision

1. **Tidak mengaktifkan publikasi `supabase_realtime` untuk tabel mana pun.**
2. **Menggunakan server-sent Supabase Realtime Broadcast & Presence** pada channel `review:${shareToken}` (`src/lib/supabase/broadcast.ts`), yang hanya dipancarkan oleh Route Handler **setelah** transaksi database berhasil commit.
3. **Model "Signal-Only, Never Trust Payload" (`src/lib/supabase/use-review-realtime.ts`):** Client memperlakukan setiap event Broadcast semata-mata sebagai sinyal _invalidate cache_. Hook mengumpulkan burst event dalam debounce 400 ms lalu memicu `GET /api/review/[token]` untuk mengambil state otoritatif terbaru dari server (sekaligus menyegarkan signed image URL dan menyaring draft milik author lain).
4. **Resync otomatis:** Hook melakukan refetch ulang saat koneksi Realtime terhubung kembali, browser kembali online, jendela kembali aktif (`visibilitychange`), dan lewat timer keamanan 50 menit sebelum signed URL Storage (TTL 1 jam) kedaluwarsa.
5. **Paritas `/demo`:** Halaman demo offline memakai `BroadcastChannel('signoff-demo')` + `localStorage` (`src/lib/demo/demo-store.ts`) agar pengalaman dua tab tetap identik tanpa env Supabase.

## Consequences

- **Positif:** Pengirim event palsu pada channel publik maksimal hanya bisa memicu refetch ulang ke API yang otoritatif, tidak pernah bisa menyuntikkan data palsu atau mengintip draft pin tamu lain.
- **Positif:** Signed URL gambar otomatis diperbarui sebelum habis masa berlakunya.
- **Trade-off:** Ada jeda refetch ~400 ms + 1 request HTTP GET dibanding mutasi state optimistis dari payload Broadcast; namun jauh lebih aman dan menghilangkan risiko _state drift_.
