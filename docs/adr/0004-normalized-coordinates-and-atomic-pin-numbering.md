# ADR 0004: Normalized Canvas Coordinates & Atomic `create_pin(...)`

**Status:** Accepted

## Context

Desain ditinjau di berbagai ukuran layar (desktop 1440 px, laptop, hingga HP 320–390 px) dan berbagai level zoom (50%–300%). Jika koordinat pin disimpan dalam satuan piksel mentah (`px`), posisi pin akan meleset saat dirender ulang di viewport berbeda atau saat mode pan/zoom dipakai. Di sisi lain, dua pengulas (atau klien & desainer) bisa menaruh pin pada frame yang sama secara bersamaan — tanpa sinkronisasi transaksi database, keduanya berisiko mendapat `pin_number` kembar dan gagal menabrak constraint `UNIQUE (frame_id, pin_number)`.

## Decision

1. **Hanya koordinat ternormalisasi `[0.0, 1.0]` (`src/lib/canvas/coordinates.ts`):**
   - Posisi titik dihitung relatif terhadap `getBoundingClientRect()` permukaan gambar (`clamp((clientX - rect.left) / rect.width, 0, 1)`), yang otomatis memperhitungkan scroll dan transform zoom/pan.
   - Area drag dinormalisasi ke sudut kiri-atas (`min(x1, x2)`, `min(y1, y2)`) dengan lebar/tinggi absolut (`abs(x2 - x1)`). Jika kedua sumbu `< 0.015`, micro-drag otomatis diciutkan menjadi `point` agar ketukan jari/mouse yang sedikit tergeser tidak menjadi kotak kosong.
   - Nilai `NaN`, `Infinity`, negatif, maupun di atas `1` dijepit aman sebelum disimpan maupun saat dirender, dan constraint database memperkuat `CHECK (x_norm >= 0 AND x_norm <= 1)`.
2. **Penomoran pin atomik lewat Postgres RPC `create_pin(...)` (`supabase/migrations/001_initial_schema.sql`):**
   - Route Handler `POST /api/review/[token]/pins` tidak menghitung `max(pin_number) + 1` di aplikasi Node.
   - Fungsi Postgres `create_pin(...)` mengunci baris frame induk dengan `SELECT ... FROM design_frames WHERE id = $1 FOR UPDATE`, menghitung nomor berikutnya secara atomik, lalu menyisipkan baris `pins` dan komentar pertama `pin_comments` dalam satu transaksi.

## Consequences

- **Positif:** Pin selalu presisi di segala ukuran layar dan tahan _race condition_ ketika beberapa orang memberi komentar bersamaan.
- **Konsekuensi:** Karena nomor dialokasikan saat pin dibuat (termasuk draft klien), menghapus draft dapat menyisakan celah nomor urut; hal ini diterima agar nomor pin yang sudah dikirim tidak pernah bergeser setelah disebut di chat.
