# Coding & Style Rules — SignOff

Dokumen ini menetapkan standar kode, penamaan, struktur, UI copy, keamanan API, dan pengujian agar seluruh programmer (maupun agen AI) yang membaca codebase **SignOff** menghasilkan kode dengan gaya dan kualitas yang konsisten.

Aturan arsitektur keras tetap mengacu pada [AGENTS.md](../AGENTS.md) dan keputusan pada [docs/adr/](adr/README.md).

---

## 1. Bahasa, Format & TypeScript

- **Strict TypeScript:** `tsconfig.json` mengaktifkan `"strict": true`. Hindari `any`; gunakan tipe domain di [src/lib/domain/types.ts](../src/lib/domain/types.ts) atau tipe sempit (`unknown` + type guard).
- **Formatting ditegakkan mesin, bukan didiskusikan:**
  - [Prettier](../.prettierrc.json) adalah satu-satunya sumber format: lebar baris `100`, **double quotes**, **semicolon**, trailing comma (`es5`), dan **urutan class Tailwind** otomatis (`prettier-plugin-tailwindcss`).
  - [.editorconfig](../.editorconfig) + [.gitattributes](../.gitattributes): `UTF-8`, indentasi `2` spasi, line ending `LF` di semua OS, trailing newline.
  - Jalankan `npm run format` (atau Format on Save). Hook `pre-commit` dan CI menolak file yang belum diformat. Jangan merapikan format secara manual di PR.
- **Aturan ESLint proyek ([eslint.config.mjs](../eslint.config.mjs)), semua `error` kecuali disebut:**
  - `consistent-type-imports`: import yang hanya untuk tipe ditulis `import { type X }` / `import type`.
  - `eqeqeq` (`smart`), `prefer-const`, `no-var`, `object-shorthand`.
  - `no-unused-vars`: variabel/argumen yang sengaja tidak dipakai diberi awalan `_`.
  - `no-console` (`warn`): hanya `console.error`/`console.warn` di kode aplikasi.
  - `no-restricted-imports`: arah import Atomic Design dan larangan import modul server-only (lihat §3) **dicek otomatis**.
  - `react-hooks/exhaustive-deps`: dependency array harus lengkap; kalau sengaja tidak, beri komentar alasan di baris `eslint-disable-next-line`.
- **Imports & Path Alias:**
  - Selalu pakai alias `@/*` untuk file di `src/` (jangan memakai `../../../` panjang antar fitur).
  - Modul built-in Node wajib memakai prefix `node:` (`node:crypto`, `node:fs`, `node:path`).
  - Import yang hanya dipakai sebagai tipe wajib memakai `import type`.
  - Modul rahasia/privileged (`admin.ts`, `actor.ts`, `input-limits.ts`, `orphan-cleanup.ts`) wajib menyertakan `import "server-only";` di baris pertama.

---

## 2. Struktur File & Penamaan

| Area                    | Konvensi Penamaan                           | Contoh                                            |
| ----------------------- | ------------------------------------------- | ------------------------------------------------- |
| Next.js Pages & Layouts | `page.tsx`, `layout.tsx`                    | `src/app/r/[token]/layout.tsx`                    |
| API Route Handlers      | `route.ts`                                  | `src/app/api/projects/[id]/versions/route.ts`     |
| Komponen React          | `PascalCase.tsx` sesuai layer Atomic Design | `src/components/molecules/SharePanel.tsx`         |
| Helper & Utility        | `kebab-case.ts` dengan export `camelCase`   | `src/lib/seo/review-metadata.ts`                  |
| Migrasi Database        | `NNN_snake_case.sql` urut menaik            | `supabase/migrations/002_owner_read_only_rls.sql` |
| Unit / UI Tests         | `*.test.ts` atau `*.test.tsx`               | `src/__tests__/api-edge-cases.test.ts`            |
| ADR                     | `NNNN-kebab-case.md`                        | `docs/adr/0001-*.md`                              |

---

## 3. Aturan React, Atomic Design & Performa Frontend

1. **Aliran Dependensi Atomic Design (Satu Arah ke Bawah):**
   `src/app/**/page.tsx` → `templates/` → `organisms/` → `molecules/` → `atoms/`.
   - `atoms/` dilarang mengimpor `molecules/`, `organisms/`, atau `templates/`.
   - Komponen tidak memanggil API route langsung kecuali Pages (`src/app/**`) atau modal/form khusus yang memang menerima handler props dari Page (`ReviewWorkspace` murni menerima callbacks lewat props agar tetap bisa dipakai ulang oleh `/projects/[id]`, `/r/[token]`, dan `/demo`).
2. **Server Component secara Default:**
   - Hanya tambahkan `"use client"` jika komponen memakai hook (`useState`, `useEffect`), browser API, atau event handler.
   - Route publik (`/`, `/demo`) harus menjaga metadata di Server Component (`page.tsx` atau `layout.tsx`) dan membatasi JS client (`LandingAuthLink` tidak boleh mengimpor `@supabase/supabase-js`).
3. **Code-Splitting Overlay Berat:**
   - Dialog, slider pembanding, dan panel yang hanya muncul setelah interaksi user wajib diimpor memakai `next/dynamic` + `{ ssr: false }` dan di-mount secara kondisional (`{open && <Modal ... />}`).
4. **Cegah Kebocoran Browser & Event Listener:**
   - `useEffect` yang memasang listener (`window.addEventListener`) **wajib** memiliki dependency array eksplisit + fungsi `return () => removeEventListener(...)`.
   - Setiap pemakaian `URL.createObjectURL(...)` wajib disertai `URL.revokeObjectURL(...)` saat item dihapus, submit selesai, maupun _unmount_.
5. **Konvensi Visual & UX Copy ([BRANDING.md](BRANDING.md) & [UI_UX_GUIDELINES.md](UI_UX_GUIDELINES.md)):**
   - **Bahasa UI:** Seluruh teks tombol, label, pesan error, dan empty state memakai **Bahasa Indonesia** yang natural dan singkat. Jangan mencampur teks teknis mentah Postgres/Stack Trace ke UI.
   - **Palet Warna:** Ink `#141414`, Paper `#F3F3EF`, Canvas Slate `#0F172A`. Warna status **hanya** untuk sinyal pin/versi nyata (`#F43F5E` Open, `#3B82F6` Dikerjakan, `#10B981` Selesai/ACC).
   - **Tipografi Data & Target Sentuh:** Angka versi (`v1`, `v2`), pin (`#1`), dan tanggal jam memakai class `.font-mono-data`. Elemen klik di mobile minimum `44px` (`min-h-[44px]`).
6. **Supabase SDK di Browser Selalu Lazy ([ADR 0008](adr/0008-static-shells-and-lazy-supabase-sdk.md)):**
   - Kode client memakai `loadBrowserSupabaseClient()` dari `@/lib/supabase/client-lazy` (di dalam handler atau effect), **tidak** mengimpor `@/lib/supabase/client` langsung. SDK ~70 kB tidak boleh masuk _First Load JS_ halaman mana pun.
   - Jangan membaca cookie/sesi di Server Component bersama (`layout.tsx`, `not-found.tsx`); itu membuat semua route jadi dynamic. Petunjuk UI seperti "sudah login?" diambil di browser lewat `hasSupabaseAuthCookie()`.
7. **Kontrak Callback Page → Template (agar error tidak tertelan atau dobel):**
   - Page (`src/app/**`) yang menjalankan aksi **menampilkan toast error lalu me-_reject_** (`throw`) saat gagal. Saat sukses, page tidak menampilkan toast kalau template sudah punya pesan suksesnya (mis. "Pin dihapus.", "Catatan ACC klien disimpan.").
   - Template/organism yang memanggil callback **meng-`catch`** penolakan itu: dialog tetap terbuka, dan teks yang sudah diketik user (balasan, edit, komentar pin) **tidak dihapus**. Hanya kosongkan form setelah callback sukses.
   - `fetch` di client selalu menangani jaringan putus: `fetchOrOffline()` di halaman klien, `apiMutate()` di halaman owner. Pesan offline berbahasa Indonesia, tidak pernah `"Failed to fetch"`.
8. **Satu Sumber untuk Label & Konstanta Domain:**
   - Label status, kategori, dan sumber ACC hanya dari [types.ts](../src/lib/domain/types.ts) (`PIN_STATUS_LABELS`, `PIN_CATEGORY_LABELS`, `APPROVAL_SOURCE_LABELS` / `approvalSourceLabel()`). Kalimat aktivitas dari `describeActivity()`. Jangan membuat salinan map label di komponen.
   - Batas angka (ukuran file, jumlah frame, panjang komentar) diambil dari konstanta `src/lib/**` (`MAX_FRAME_BYTES`, `MAX_FRAMES_PER_VERSION`, `MAX_COMMENT_LENGTH`), bukan ditulis ulang.

---

## 3b. Kode yang Mudah Dipahami

Tujuannya: orang baru bisa membaca satu file tanpa harus membuka lima file lain.

| Hal                    | Aturan                                                                                                                            | Contoh                                                         |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Handler di komponen    | `handle<Aksi>` untuk fungsi internal, `on<Aksi>` untuk props callback                                                             | `handleSubmitDrafts` memanggil prop `onSubmitDrafts`           |
| Boolean                | Diawali `is`/`has`/`can`/`should`, atau kata sifat yang jelas                                                                     | `isArchived`, `hasPasscode`, `canManage`, `locked`             |
| State terbuka/tertutup | `<nama>Open` + setter `set<Nama>Open`                                                                                             | `shareOpen`, `setShareOpen`                                    |
| Konstanta modul        | `SCREAMING_SNAKE_CASE`                                                                                                            | `MAX_FRAMES_PER_VERSION`, `OFFLINE_MESSAGE`                    |
| Alur kontrol           | Early return untuk kasus tolak/kosong; hindari `if` bersarang lebih dari 2 tingkat                                                | `if (!bundle) return;` di awal handler                         |
| Komentar               | Jelaskan **kenapa** (alasan bisnis, bug yang dicegah, batasan platform), bukan apa yang sudah jelas dari kode                     | `// Ctrl+R must not resolve a pin` daripada `// cek key`       |
| Ukuran                 | Fungsi > ~60 baris atau komponen > ~400 baris adalah sinyal untuk dipecah (helper di `src/lib`, sub-komponen di layer yang tepat) | Logika aktivitas dipindah ke `lib/utils/activity.ts`           |
| Bahasa kode            | Nama variabel, fungsi, dan komentar dalam bahasa Inggris; teks yang dilihat user dalam Bahasa Indonesia                           | `describeActivity()` mengembalikan `"menandai Pin #3 selesai"` |
| Ekspor                 | Named export untuk semua modul, kecuali file yang diwajibkan Next.js (`page`, `layout`, `route`, dll.)                            | `export function SharePanel(...)`                              |

---

## 4. Aturan API Route Handlers & Keamanan

Setiap endpoint di `src/app/api/**` harus mengikuti pola seragam berikut:

```ts
export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    // 1. Auth & kepemilikan (requireOwnerProject / requireReviewContext / getAuthenticatedOwner)
    // 2. Parse JSON aman: await req.json().catch(() => null) -> tolak 400 jika invalid
    // 3. Validasi input & batas ukuran (cleanCommentBody / validatePlannedUploads / length caps)
    // 4. Policy guard terpusat (assertCanCreatePin / assertCanMutateReview / assertCanApproveVersion)
    // 5. Mutasi DB melalui createAdminSupabaseClient() (dengan kondisi atomik jika perlu)
    // 6. Catat project_activity (jika aksi signifikan) & broadcastReviewEvent(...) SETELAH DB commit
    return NextResponse.json({ ... }, { status: 200 });
  } catch (err) {
    return handleApiError(err);
  }
}
```

Aturan wajib di lapisan API:

- **Jangan pernah memakai `await req.json()` tanpa `.catch(() => null)`** — payload JSON rusak harus menghasilkan `400`, bukan `500`.
- **Jangan pernah mempercayai `author_role`, `author_name`, `guestId`, `approval_method`, atau `approval_statement` dari request body** — semuanya wajib diturunkan server dari actor/template.
- **Jangan pernah membocorkan `passcode_hash`, `owner_id` sensitif, atau error mentah internal ke response JSON**; selalu gunakan `handleApiError(err)`.
- **Jangan pernah menyinkronkan error tanpa rollback:** jika langkah DB setelah upload/mutasi gagal, bersihkan resource terkait (seperti pola di `POST /api/projects/[id]/versions`).

---

## 5. Aturan SEO & Metadata

- Semua konstanta identitas, canonical URL (`canonicalUrl()`), JSON-LD, `sitemap.ts`, dan `robots.ts` harus bersumber dari [src/lib/seo/site.ts](../src/lib/seo/site.ts) (di-import lewat `@/lib/seo`).
- Halaman privat, halaman auth (`/login`, `/reset-password`, `/dashboard`, `/settings`, `/projects/[id]`), serta link review tamu (`/r/[token]`) wajib memakai `robots: { index: false, follow: false }` **dan** header `X-Robots-Tag: noindex` (diatur di [next.config.ts](../next.config.ts)).
- **Jangan menambahkan halaman privat ke `disallow` di robots.txt** ([ADR 0009](adr/0009-crawlable-noindex-for-private-pages.md)). Crawler hanya bisa mematuhi `noindex` di halaman yang boleh ia ambil; `disallow` hanya untuk endpoint (`/api/`, `/auth/`).
- Halaman publik baru (dapat diindeks) wajib memakai `buildPublicPageMetadata({ path, ... })` untuk canonical + OpenGraph, dan ditambahkan ke `buildSitemapEntries()`.
- Header cache panjang hanya untuk file statis (`/brand/:path*`, `/demo/:path+`). Jangan memasang `max-age` pada pola yang juga cocok dengan HTML halaman.
- Metadata link `/r/[token]` dilarang mengekspos URL frame desain, daftar pin, atau status apakah passcode aktif/tidak.

---

## 6. Aturan Pengujian & Definition of Done

1. **Wajib Uji 3 Sudut Pandang:** Setiap helper logika, policy guard, atau Route Handler baru wajib dilengkapi test di `src/__tests__/` yang mencakup:
   - **Positive cases:** alur sukses sesuai kontrak.
   - **Negative cases:** caller tanpa auth (`401`), salah peran/kepemilikan (`403`/`404`), payload salah (`400`), kondisi terkunci (`409`), dan rate-limit (`429`).
   - **Boundary / Edge cases:** batas panjang tepat di maksimum (`2000` char), `NaN`/`Infinity`, array kosong, duplikat ID, ras/konkurensi, atau tepat di batas waktu (`24 jam`).
   - **Perilaku user saat gagal:** teks yang sudah diketik tetap ada, dialog tetap terbuka, dan pesan errornya terlihat.
   - Pola, helper, dan jebakan umum (router mock, `act` async, SDK lazy, E2E) ada di [TESTING.md](TESTING.md).
2. **Definition of Done sebelum commit / PR:** seluruh perintah di bawah wajib lulus tanpa error (CI menjalankan hal yang sama):
   ```powershell
   npm run check        # typecheck + lint + format:check + unit test
   npm run build
   npm run test:e2e     # jika menyentuh alur di browser
   ```
3. **Konvensi Commit (Conventional Commits, dicek hook `commit-msg`):**
   Gunakan format `<type>(<scope>): <ringkasan imperatif bahasa Inggris>` — mis. `feat(api): ...`, `fix(ui): ...`, `perf(web): ...`, `feat(seo): ...`, `test: ...`, `docs: ...`, `chore(config): ...`. Pisahkan commit secara atomik per perubahan logis (jangan mencampur migrasi DB, refactor besar UI, dan docs dalam satu commit jika bisa dipisah bersih). Detail alur branch & PR ada di [CONTRIBUTING.md](../CONTRIBUTING.md).
