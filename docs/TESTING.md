# Panduan Testing — SignOff

Standar test yang sama untuk semua orang: apa yang diuji, di mana file-nya, dan pola yang dipakai. Definition of Done ada di [CODING_RULES.md §6](CODING_RULES.md#6-aturan-pengujian--definition-of-done).

---

## 1. Lapisan test

| Lapisan             | Alat                                | Lokasi                        | Kapan dipakai                                                                  |
| ------------------- | ----------------------------------- | ----------------------------- | ------------------------------------------------------------------------------ |
| Unit (logika murni) | Vitest                              | `src/__tests__/*.test.ts`     | Helper `src/lib/**`: koordinat, policy, format WA, aktivitas, upload, SEO      |
| API route           | Vitest, env `node`                  | `src/__tests__/api-*.test.ts` | Setiap `route.ts`: 401/403/404/400/409/429/500 + jalur sukses                  |
| Komponen            | Vitest + Testing Library (jsdom)    | `components-*.test.tsx`, dll. | Atom, molecule, organism, template: interaksi user, keyboard, a11y             |
| Halaman             | Vitest + Testing Library            | `page-*.test.tsx`             | `src/app/**/page.tsx` dengan `fetch` dan `next/navigation` di-mock             |
| End-to-end          | Playwright (Edge, desktop + mobile) | `e2e/*.spec.ts`               | Alur penting di browser sungguhan: klien ACC, desainer share, regresi keyboard |

Aturan praktis: **logika masuk unit test, perilaku masuk component/page test, dan hanya alur yang benar-benar butuh browser masuk E2E** (E2E lambat, terutama saat dev server baru compile halaman).

---

## 2. Perintah

```powershell
npm test                 # semua unit/component/page test
npm run test:watch       # mode watch saat coding
npx vitest run src/__tests__/page-login.test.tsx -t "magic link"   # satu file / satu test
npm run test:coverage    # laporan coverage (HTML di coverage/index.html)
npm run test:e2e         # Playwright; memakai dev server di :3000 kalau sudah jalan
npx playwright test --project=desktop --workers=1   # E2E lebih stabil di mesin pelan
```

**Target coverage:** baris ≥ 95% dan branch ≥ 90% untuk keseluruhan repo. Jangan menurunkan angka yang ada. File yang memang tidak bisa diuji unit (misalnya `layout.tsx` root) dikecualikan di [vitest.config.ts](../vitest.config.ts), bukan diabaikan diam-diam.

---

## 3. Apa yang wajib diuji (3 sudut pandang)

Setiap perubahan logika, route, atau komponen interaktif membawa test untuk:

1. **Positive:** alur sukses sesuai kontrak (status code, payload, teks yang muncul).
2. **Negative:** tanpa login (401), bukan pemilik/bukan penulis (403/404), JSON rusak (400), versi terkunci/arsip (409), rate limit (429), server/jaringan gagal (500 / offline).
3. **Edge & perilaku user:** batas panjang tepat di maksimum, input kosong/spasi, duplikat, klik ganda, Esc/Tab di dialog, data yang dimuat belakangan, **apa yang terjadi pada teks yang sudah diketik saat aksi gagal**.

Saat memperbaiki bug, tulis test yang **gagal sebelum fix** dan beri label `(bug fix)` di nama test-nya, supaya regresinya terlihat jelas.

---

## 4. Pola dan helper yang dipakai

### 4.1 Supabase palsu untuk API route — `helpers/fake-supabase.ts`

```ts
import { createFakeAdmin, routeDb, type FakeAdmin } from "./helpers/fake-supabase";

const h = vi.hoisted(() => ({ fake: null as unknown as FakeAdmin }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminSupabaseClient: () => h.fake.client }));

beforeEach(() => {
  h.fake = createFakeAdmin();
});

it("404 untuk proyek milik orang lain", async () => {
  h.fake.setHandler(routeDb({ projects: { data: null } })); // jawab per tabel
  // ...panggil handler route
  expect(h.fake.callsFor("projects")[0].filters).toEqual({ id: "p1", owner_id: "o1" });
});
```

- `routeDb({ "tabel:op": hasil, tabel: hasil | fn })` menjawab query berdasarkan tabel dan operasi (`select`, `insert`, `update`, `delete`, `upsert`).
- `callsFor(tabel, op?)` merekam payload dan filter, jadi test bisa memastikan **query dibatasi ke proyek yang benar** (penting untuk mencegah IDOR).
- Storage, RPC, channel Realtime, dan `auth.admin` juga tersedia sebagai `vi.fn()`.
- Test lama (`api-routes.test.ts`) memakai antrean `mockResolvedValueOnce`; untuk test baru, pakai `routeDb` supaya tidak rapuh terhadap urutan query.

### 4.2 Halaman dan komponen

- **Router:** kembalikan objek router yang **stabil** dari mock `useRouter`. Objek baru di setiap render memicu `useEffect([router])` berulang kali, dan itu bukan bug aplikasi.
- **`fetch`:** `vi.stubGlobal("fetch", vi.fn(...))` dengan tabel `routes["METHOD /url"]`; lihat `page-review-room.test.tsx`.
- **Aksi di workspace:** `helpers/workspace-actions.ts` punya `placePin`, `reply`, `editFirstComment`, `deleteFirstComment`, `stubImageLoading`.
- **Dialog `next/dynamic`:** muncul asinkron; pakai `findBy…`/`findAllBy…`, bukan `getBy…`.
- **Supabase SDK di-load lazy** (`loadBrowserSupabaseClient`). Setelah render, tunggu `await act(async () => { await vi.dynamicImportSettled(); })` sebelum memicu event channel.
- **Timer:** `vi.useFakeTimers()` lalu `await act(async () => { await vi.advanceTimersByTimeAsync(ms); })`. Selalu kembalikan dengan `vi.useRealTimers()`.
- **`act` dengan callback async:** tulis `await act(async () => { kerjakan(); })`. Jangan `act(() => promise)`, karena React menganggapnya act async yang tidak ditunggu dan merusak test berikutnya.
- **jsdom tidak me-load gambar** dan tidak punya `scrollTo`. Polyfill ada di `setup.ts`; untuk `new Image()` pakai `stubImageLoading()`.

### 4.3 Query yang dipakai

Urutan preferensi Testing Library: `getByRole(name)` → `getByLabelText` → `getByPlaceholderText` → `getByText`. Menemukan elemen lewat _role_ sekaligus menguji aksesibilitasnya. Hindari `data-testid` kecuali untuk permukaan kanvas.

### 4.4 E2E

- Next.js merender `role="alert"` tersembunyi untuk route announcer. Saring dengan teks: `page.getByRole("alert").filter({ hasText: "…" })`.
- Kunjungan pertama ke sebuah route di dev server bisa makan puluhan detik untuk compile. Timeout panjang di E2E biasanya berarti server lambat, bukan bug. Ulangi dengan `--workers=1` sebelum menyimpulkan.
- Alur desainer/klien dites di `/demo` supaya tidak butuh Supabase.

---

## 5. Hal yang tidak boleh

- Menulis test yang hanya mengulang implementasi (`expect(fn).toHaveBeenCalled()` tanpa memeriksa hasil yang terlihat user).
- `it.skip` / `it.only` yang ter-commit.
- Mengakses Supabase asli atau internet dari unit test.
- Menurunkan threshold atau menambah `exclude` coverage untuk menutupi kode yang belum dites.
