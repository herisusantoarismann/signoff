import Link from "next/link";
import { LandingAuthLink } from "@/components/atoms/LandingAuthLink";
import { HeaderLocaleToggle } from "@/components/atoms/HeaderLocaleToggle";
import { buildLandingJsonLd, buildPublicPageMetadata } from "@/lib/seo";

export const dynamic = "force-static";

export const metadata = buildPublicPageMetadata({
  path: "/",
});

/* Landing (S01). One idea, told the way the logo tells it: pin → komentar → ACC.
   Ink on paper; colour appears only as real pin status. All content is the fictional
   KopiKita demo project, the same one /demo loads. */

const WA_MESSAGES = [
  { who: "Budi", text: "Kak, yang judul atas geser dikit ya" },
  { who: "Budi", text: "Terus warna tombolnya kurang nendang" },
  { who: "Budi", text: "Eh yang tadi maksudnya yang kiri itu lho" },
  { who: "Budi", text: "Oke kayaknya udah, tapi nanti aku cek lagi ya" },
];

const PINNED = [
  { n: 1, cat: "Layout", text: "Jarak judul hero ke badge terlalu rapat", status: "open" as const },
  {
    n: 2,
    cat: "Warna/Visual",
    text: "Tombol “Pesan Sekarang” kurang kontras",
    status: "in_progress" as const,
  },
  {
    n: 3,
    cat: "Typo/Teks",
    text: "“Matcha Oat Latte”, bukan “Macha”",
    status: "resolved" as const,
  },
];

const STATUS_DOT = {
  open: "bg-[#F43F5E]",
  in_progress: "bg-[#3B82F6]",
  resolved: "bg-[#10B981]",
};

const STATUS_LABEL = { open: "Open", in_progress: "Dikerjakan", resolved: "Selesai" };

export default function LandingPage() {
  const jsonLd = buildLandingJsonLd();

  return (
    <div className="flex min-h-screen flex-col bg-[#F3F3EF] text-[#141414]">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <header className="flex items-center justify-between gap-2 border-b border-[#DFDFD8] bg-[#F3F3EF] px-4 py-3 sm:px-8">
        <Link
          href="/"
          className="flex min-h-[44px] shrink-0 items-center"
          aria-label="SignOff, beranda"
        >
          <img
            src="/brand/signoff-lockup-light.svg"
            alt="SignOff"
            width={157}
            height={40}
            className="h-6 w-auto sm:h-7"
          />
        </Link>
        <nav className="flex items-center gap-1.5 sm:gap-2" aria-label="Utama">
          <HeaderLocaleToggle />
          <LandingAuthLink
            guestLabel="Masuk"
            authedLabel="Dashboard"
            className="inline-flex min-h-[44px] items-center rounded px-3 text-sm font-semibold whitespace-nowrap text-[#52524E] hover:text-[#141414]"
          />
          <Link
            href="/demo"
            className="inline-flex min-h-[44px] items-center rounded bg-[#141414] px-4 text-sm font-semibold whitespace-nowrap text-[#F3F3EF] hover:bg-neutral-800"
          >
            Coba demo
          </Link>
        </nav>
      </header>

      <main className="flex-1">
        {/* Hero: the mechanism, demonstrated */}
        <section className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-10 px-4 py-10 sm:px-8 sm:py-16 lg:grid-cols-[1fr_1.05fr] lg:py-20">
          <div>
            <h1 className="text-4xl leading-[1.02] font-bold tracking-[-0.03em] sm:text-6xl">
              Revisi terarah.
              <br />
              ACC jelas.
              <br />
              Bebas drama.
            </h1>
            <p className="mt-5 max-w-[46ch] text-base text-[#52524E] sm:text-lg">
              Kirim satu link review ke klien lewat WhatsApp. Klien menandai langsung di atas
              desain, tanpa daftar akun. Setiap ronde berakhir dengan ACC yang tercatat: nama,
              waktu, dan versi yang disetujui.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link
                href="/demo"
                className="inline-flex min-h-[48px] items-center rounded bg-[#141414] px-6 text-sm font-semibold text-[#F3F3EF] hover:bg-neutral-800"
              >
                Coba demo, tanpa daftar
              </Link>
              <LandingAuthLink
                guestLabel="Buat akun desainer"
                authedLabel="Buka dashboard"
                className="inline-flex min-h-[48px] items-center rounded border border-[#141414] px-6 text-sm font-semibold text-[#141414] hover:bg-[#141414] hover:text-[#F3F3EF]"
              />
            </div>
          </div>

          {/* Product proof: a real frame, a real pin, and the leader callout from the logo */}
          <figure className="relative">
            <div className="rounded-lg bg-[#0F172A] p-3 shadow-2xl sm:p-4">
              <div className="relative overflow-hidden rounded">
                <img
                  src="/demo/kopikita-v2-hero.svg"
                  alt="Desain landing page KopiKita versi 2 dengan pin revisi"
                  width={1280}
                  height={800}
                  fetchPriority="high"
                  className="block h-auto w-full"
                />
                <span
                  aria-hidden="true"
                  style={{ left: "22%", top: "21%" }}
                  className="font-mono-data absolute flex h-7 w-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white bg-[#F43F5E] text-xs font-bold text-[#141414] shadow"
                >
                  1
                </span>
                {/* dot → 45° leader → ink note */}
                <svg
                  aria-hidden="true"
                  className="absolute"
                  style={{ left: "22%", top: "21%", width: 40, height: 40 }}
                >
                  <line x1="0" y1="0" x2="40" y2="40" stroke="#F3F3EF" strokeWidth="2.5" />
                </svg>
                <div
                  aria-hidden="true"
                  style={{ left: "calc(22% + 40px)", top: "calc(21% + 38px)" }}
                  className="absolute max-w-[56%] bg-[#141414] px-3 py-2 text-xs text-[#F3F3EF] shadow-lg ring-1 ring-[#F3F3EF]/40 sm:text-sm"
                >
                  <span className="font-mono-data font-bold">#1</span> Jarak judul ke badge terlalu
                  rapat
                </div>
              </div>
            </div>
            <figcaption className="sr-only">
              Contoh: klien menaruh pin nomor 1 di judul, catatannya tertambat di titik itu.
            </figcaption>
          </figure>
        </section>

        {/* How it works: one continuous line, drawn like the mark */}
        <section
          className="border-t border-[#141414] bg-[#F3F3EF] px-4 py-14 sm:px-8 sm:py-20"
          aria-labelledby="cara-kerja"
        >
          <div className="mx-auto max-w-6xl">
            <h2
              id="cara-kerja"
              className="max-w-[24ch] text-3xl font-bold tracking-[-0.02em] sm:text-4xl"
            >
              Satu alur dari titik pertama sampai ACC
            </h2>

            <ol className="relative mt-12 grid grid-cols-1 gap-10 md:grid-cols-3 md:gap-0">
              {/* the leader line running through all three steps (desktop) */}
              <span
                aria-hidden="true"
                className="absolute top-[14px] right-[14px] left-[14px] hidden h-[3px] bg-[#141414] md:block"
              />
              {/* the same line, vertical (phone) */}
              <span
                aria-hidden="true"
                className="absolute top-[14px] bottom-6 left-[14px] w-[3px] bg-[#141414] md:hidden"
              />

              <li className="relative pl-12 md:pr-8 md:pl-0">
                <span
                  aria-hidden="true"
                  className="absolute top-0 left-0 block h-[30px] w-[30px] rounded-full bg-[#141414] md:relative"
                />
                <h3 className="mt-0 text-xl font-bold md:mt-6">Klien menandai</h3>
                <p className="mt-2 max-w-[34ch] text-[#52524E]">
                  Ketuk titik atau tarik area di desain. Tiap catatan dapat nomor dan kategori,
                  bukan lagi &ldquo;yang kiri itu&rdquo;.
                </p>
              </li>
              <li className="relative pl-12 md:px-8">
                <span
                  aria-hidden="true"
                  className="absolute top-[2px] left-[2px] block h-[26px] w-[26px] rotate-45 border-[3px] border-[#141414] bg-[#F3F3EF] md:relative"
                />
                <h3 className="mt-0 text-xl font-bold md:mt-6">Desainer membereskan</h3>
                <p className="mt-2 max-w-[34ch] text-[#52524E]">
                  Diskusi per pin, status Open → Dikerjakan → Selesai, lalu unggah versi baru.
                  Bandingkan <span className="font-mono-data">v1</span> dan{" "}
                  <span className="font-mono-data">v2</span> dengan slider.
                </p>
              </li>
              <li className="relative pl-12 md:pl-8">
                <span
                  aria-hidden="true"
                  className="absolute top-0 left-0 block h-[30px] w-[30px] bg-[#141414] md:relative"
                />
                <h3 className="mt-0 text-xl font-bold md:mt-6">Klien ACC, versi terkunci</h3>
                <p className="mt-2 max-w-[34ch] text-[#52524E]">
                  Persetujuan final dicatat dengan nama dan waktu. Revisi susulan masuk ke versi
                  baru, bukan diam-diam ke yang sudah disetujui.
                </p>
              </li>
            </ol>
          </div>
        </section>

        {/* WhatsApp vs pins: show the difference instead of claiming it */}
        <section
          className="border-t border-[#DFDFD8] bg-white px-4 py-14 sm:px-8 sm:py-20"
          aria-labelledby="vs-wa"
        >
          <div className="mx-auto max-w-6xl">
            <h2
              id="vs-wa"
              className="max-w-[26ch] text-3xl font-bold tracking-[-0.02em] sm:text-4xl"
            >
              Feedback yang sama, tanpa menebak
            </h2>
            <div className="mt-10 grid grid-cols-1 gap-8 md:grid-cols-2">
              <div>
                <p className="text-sm font-semibold text-[#52524E]">Di chat WhatsApp</p>
                <ul className="mt-3 space-y-2" aria-label="Contoh feedback lewat chat">
                  {WA_MESSAGES.map((m, i) => (
                    <li
                      key={i}
                      className="w-fit max-w-[90%] rounded-lg rounded-tl-none bg-[#F3F3EF] px-3.5 py-2.5 text-[15px]"
                    >
                      {m.text}
                    </li>
                  ))}
                </ul>
                <p className="mt-4 text-sm text-[#52524E]">
                  Mana yang sudah beres? Versi mana yang disetujui? Tidak ada yang tahu pasti.
                </p>
              </div>
              <div>
                <p className="text-sm font-semibold text-[#52524E]">Di SignOff</p>
                <ul
                  className="mt-3 divide-y divide-[#DFDFD8] border-y border-[#141414]"
                  aria-label="Contoh feedback bernomor"
                >
                  {PINNED.map((p) => (
                    <li key={p.n} className="flex items-start gap-3 py-3">
                      <span
                        className={`font-mono-data mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 border-white text-xs font-bold text-[#141414] shadow ${STATUS_DOT[p.status]}`}
                      >
                        {p.n}
                      </span>
                      <div className="min-w-0">
                        <p className="text-[15px] font-medium">{p.text}</p>
                        <p className="mt-0.5 text-xs text-[#52524E]">
                          {p.cat} · {STATUS_LABEL[p.status]}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
                <p className="mt-4 text-sm text-[#52524E]">
                  Tiap catatan tertambat di titiknya, punya status, dan bisa diringkas ke WhatsApp
                  dengan satu tombol.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* The sign-off, as it actually looks */}
        <section
          className="border-t border-[#DFDFD8] bg-[#F3F3EF] px-4 py-14 sm:px-8 sm:py-20"
          aria-labelledby="bukti-acc"
        >
          <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-10 lg:grid-cols-[1fr_1.1fr]">
            <div>
              <h2
                id="bukti-acc"
                className="max-w-[20ch] text-3xl font-bold tracking-[-0.02em] sm:text-4xl"
              >
                ACC yang bisa ditunjukkan
              </h2>
              <p className="mt-4 max-w-[44ch] text-[#52524E]">
                Saat klien menyetujui, versi itu dikunci dan tercatat sebagai bukti: siapa, kapan,
                versi berapa. Salin ke WhatsApp dengan satu tombol, jadi tidak ada lagi
                &ldquo;kayaknya waktu itu belum final&rdquo;.
              </p>
            </div>
            <div
              aria-label="Contoh bukti ACC"
              role="img"
              className="bg-[#141414] p-5 text-[#F3F3EF] shadow-2xl sm:p-6"
            >
              <div className="flex items-start gap-4">
                <div className="relative h-12 w-12 shrink-0 bg-[#F3F3EF]">
                  <span className="absolute right-1.5 bottom-1.5 h-2 w-2 rounded-full bg-[#10B981]" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs text-[#F3F3EF]/70">
                    <span className="font-mono-data font-semibold text-[#F3F3EF]">ACC · v2</span> ·
                    Disetujui lewat link review
                  </p>
                  <p className="mt-0.5 text-xl font-bold">Budi, KopiKita Roastery</p>
                  <p className="font-mono-data mt-1 text-sm text-[#F3F3EF]/85">
                    27 Nov 2026, 14.48
                  </p>
                  <p className="mt-3 text-sm text-[#F3F3EF]/85">
                    &ldquo;Saya (Budi) menyetujui desain v2 sebagai versi final.&rdquo;
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Close */}
        <section className="bg-[#141414] px-4 py-14 text-[#F3F3EF] sm:px-8 sm:py-20">
          <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 md:flex-row md:items-end">
            <h2 className="max-w-[18ch] text-3xl font-bold tracking-[-0.02em] sm:text-5xl">
              Ronde revisi berikutnya, selesai dengan ACC.
            </h2>
            <div className="flex flex-wrap gap-3">
              <Link
                href="/demo"
                className="inline-flex min-h-[48px] items-center rounded bg-[#F3F3EF] px-6 text-sm font-semibold text-[#141414] hover:bg-white"
              >
                Coba demo, tanpa daftar
              </Link>
              <LandingAuthLink
                guestLabel="Buat akun desainer"
                authedLabel="Buka dashboard"
                className="inline-flex min-h-[48px] items-center rounded border border-[#F3F3EF] px-6 text-sm font-semibold text-[#F3F3EF] hover:bg-[#F3F3EF] hover:text-[#141414]"
              />
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#DFDFD8] bg-[#F3F3EF] px-4 py-6 text-sm text-[#52524E] sm:px-8">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2">
          <img
            src="/brand/signoff-lockup-light.svg"
            alt="SignOff"
            width={157}
            height={40}
            className="h-5 w-auto"
          />
          <span>Contoh di halaman ini memakai proyek fiktif KopiKita, sama seperti demo.</span>
          <Link
            href="/privasi"
            className="inline-flex min-h-[44px] items-center font-semibold text-[#141414] underline underline-offset-4"
          >
            Kebijakan privasi
          </Link>
        </div>
      </footer>
    </div>
  );
}
