# Panduan Kontribusi — SignOff

Dokumen ini menjelaskan **cara kerja sehari-hari** di repo ini, supaya kode dari siapa pun (orang, maupun agen AI) terlihat seperti ditulis oleh satu tim. Aturan _apa_ yang ditulis ada di [docs/CODING_RULES.md](docs/CODING_RULES.md); dokumen ini tentang _bagaimana_ alurnya.

> Prinsip utama: **style tidak didiskusikan di review, tapi ditegakkan mesin.** Format diurus Prettier, aturan kode diurus ESLint, dan keduanya jalan otomatis sebelum commit dan di CI. Review fokus ke logika, keamanan, dan UX.

---

## 1. Setup pertama kali

```powershell
git clone https://github.com/herisusantoarismann/signoff.git
cd signoff
npm install          # juga memasang git hooks (husky) lewat script "prepare"
npm run dev          # http://localhost:3000, /demo jalan tanpa env apa pun
```

Untuk mode full stack (Supabase), ikuti [README.md → Opsi B](README.md#opsi-b--full-stack-dengan-supabase).

**Editor (VS Code disarankan):**

- Buka repo, lalu terima saran ekstensi dari [.vscode/extensions.json](.vscode/extensions.json) (Prettier, ESLint, Tailwind CSS IntelliSense, dll.).
- [.vscode/settings.json](.vscode/settings.json) sudah menyalakan _Format on Save_ dengan Prettier dan ESLint fix saat menyimpan. [.editorconfig](.editorconfig) mengatur spasi, encoding, dan line ending untuk editor lain.
- Jangan mengubah konfigurasi format di editor masing-masing; satu-satunya sumber kebenaran adalah [.prettierrc.json](.prettierrc.json).

---

## 2. Alur kerja sebuah perubahan

1. **Ambil `main` terbaru**, lalu buat branch:

   | Jenis     | Nama branch             | Contoh                    |
   | --------- | ----------------------- | ------------------------- |
   | Fitur     | `feat/<slug-singkat>`   | `feat/revision-quota`     |
   | Perbaikan | `fix/<slug-singkat>`    | `fix/reply-lost-on-error` |
   | Lainnya   | `<type>/<slug-singkat>` | `docs/testing-guide`      |

2. **Baca dokumen yang relevan dulu** (tabel di [AGENTS.md](AGENTS.md#documentation-index)). Kalau perubahanmu menyentuh salah satu _invariant_ di AGENTS.md, tulis ADR baru di [docs/adr/](docs/adr/README.md) sebelum coding.
3. **Tulis kode + test bersamaan.** Lihat [docs/TESTING.md](docs/TESTING.md) untuk pola test yang dipakai.
4. **Jalankan gerbang lokal** sebelum push:

   ```powershell
   npm run check        # typecheck + lint + format:check + unit test
   npm run build        # wajib kalau menyentuh routing, metadata, atau config
   npm run test:e2e     # wajib kalau menyentuh alur klien/desainer di browser
   ```

5. **Commit** kecil dan atomik (lihat §3). Hook `pre-commit` otomatis merapikan file yang di-stage.
6. **Buka Pull Request** ke `main`. Isi template PR; CI harus hijau sebelum merge.

---

## 3. Commit message

Format [Conventional Commits](https://www.conventionalcommits.org/), dicek otomatis oleh hook `commit-msg` ([scripts/check-commit-msg.mjs](scripts/check-commit-msg.mjs)):

```
<type>(<scope>): <ringkasan imperatif dalam bahasa Inggris, huruf kecil>
```

| Type       | Kapan dipakai                                   |
| ---------- | ----------------------------------------------- |
| `feat`     | Fitur baru yang terlihat pengguna               |
| `fix`      | Perbaikan bug                                   |
| `perf`     | Perbaikan performa tanpa mengubah perilaku      |
| `refactor` | Ubah struktur kode tanpa mengubah perilaku      |
| `test`     | Hanya menambah/mengubah test                    |
| `docs`     | Hanya dokumentasi                               |
| `chore`    | Config, dependency, tooling                     |
| `ci`       | Workflow GitHub Actions                         |
| `build`    | Proses build / bundler                          |
| `style`    | Format saja (jarang perlu, Prettier sudah urus) |

Scope yang lazim: `api`, `ui`, `web`, `seo`, `db`, `auth`, `upload`, `realtime`, `demo`, `config`.

Contoh yang baik: `fix(api): reject pins on older versions` · `perf(web): lazy-load supabase sdk`.
Contoh yang ditolak: `update`, `Fix bug`, `wip`.

Jangan mencampur migrasi DB, refactor besar, dan perubahan docs dalam satu commit kalau bisa dipisah bersih.

---

## 4. Apa yang dijaga otomatis

| Lapisan        | Alat                                                 | Yang dicek                                                                                                       |
| -------------- | ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Editor         | `.editorconfig`                                      | UTF-8, LF, 2 spasi, newline di akhir file                                                                        |
| Saat commit    | husky + lint-staged                                  | ESLint `--fix` + Prettier pada file yang di-stage; format commit message                                         |
| Git            | `.gitattributes`                                     | Semua file teks di-commit dengan LF (Windows/macOS/Linux sama)                                                   |
| ESLint         | [eslint.config.mjs](eslint.config.mjs)               | `import type`, `===`, arah import Atomic Design, larangan import modul server-only ke komponen, hooks deps, dll. |
| Prettier       | [.prettierrc.json](.prettierrc.json)                 | Seluruh format kode + **urutan class Tailwind**                                                                  |
| TypeScript     | `tsconfig.json` (`strict`)                           | Tipe                                                                                                             |
| CI (setiap PR) | [.github/workflows/ci.yml](.github/workflows/ci.yml) | typecheck, lint (0 warning), format, unit test + coverage, build                                                 |

Kalau hook menolak commit-mu, **perbaiki masalahnya**, jangan melewati dengan `--no-verify`. CI akan menolak hal yang sama.

---

## 5. Checklist review (untuk reviewer)

Style sudah dicek mesin; reviewer fokus ke:

- [ ] **Benar:** logika sesuai kontrak di [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md); edge case (kosong, batas, offline, gagal) tertangani.
- [ ] **Aman:** tidak mempercayai input klien untuk peran/nama/ID; secret tetap di server; error mentah tidak bocor ke UI ([docs/SECURITY_AND_AUTH.md](docs/SECURITY_AND_AUTH.md)).
- [ ] **Data user tidak hilang:** saat aksi gagal, teks yang sudah diketik tetap ada dan pesan errornya jelas.
- [ ] **Test:** ada positive, negative, dan edge case; test gagal kalau perubahannya di-revert.
- [ ] **UX & brand:** Bahasa Indonesia natural dengan sapaan "kamu", target sentuh ≥ 44px, warna hanya untuk status pin.
- [ ] **Docs:** API, schema, screen, atau ADR ikut diperbarui kalau berubah.

---

## 6. Menambah dependency

Sebelum `npm install <paket>`, tanya: bisa diselesaikan dengan kode < 50 baris atau API platform? Proyek ini menargetkan free tier dan halaman yang ringan untuk HP klien. Kalau tetap perlu, sebutkan alasannya di PR, dan cek ukuran bundle lewat output `npm run build` (kolom _First Load JS_).
