import Link from "next/link";
import { buildPublicPageMetadata } from "@/lib/seo";

export const metadata = buildPublicPageMetadata({
  path: "/privasi",
  title: "Kebijakan Privasi — SignOff",
  description: "Data apa yang disimpan SignOff, untuk apa, dan cara menghapusnya.",
});

/* Plain-language privacy notice. It describes what the code actually stores; review it with
   your own counsel before a commercial launch (UU No. 27/2022 tentang Pelindungan Data Pribadi). */

const SECTIONS: { title: string; body: React.ReactNode }[] = [
  {
    title: "Data yang kami simpan",
    body: (
      <ul className="list-disc space-y-2 pl-5">
        <li>
          <strong>Desainer (pemilik akun):</strong> email, nama studio (kalau diisi), serta proyek,
          gambar desain, dan catatan yang kamu unggah.
        </li>
        <li>
          <strong>Klien yang mereview:</strong> nama yang diketik saat membuka link, pin dan
          komentar yang ditulis, dan catatan persetujuan (ACC): nama, waktu, dan versi yang
          disetujui.
        </li>
        <li>
          <strong>Keamanan:</strong> sidik acak (hash) dari alamat IP untuk membatasi tebakan
          passcode. Alamat IP aslinya tidak disimpan. Riwayat percobaan ini boleh dihapus setelah 24
          jam.
        </li>
        <li>
          <strong>Cookie:</strong> cookie sesi login untuk desainer, dan cookie sesi tamu (berlaku 7
          hari) supaya klien tidak perlu mengetik ulang nama. Tidak ada cookie iklan atau pelacak
          pihak ketiga.
        </li>
      </ul>
    ),
  },
  {
    title: "Untuk apa data dipakai",
    body: (
      <p>
        Hanya untuk menjalankan review desain: menampilkan desain dan feedback kepada desainer dan
        klien di proyek yang sama, mengirim email login, dan menyimpan bukti ACC. Data tidak dijual
        dan tidak dipakai untuk iklan.
      </p>
    ),
  },
  {
    title: "Siapa yang bisa melihat",
    body: (
      <p>
        Isi sebuah proyek hanya bisa dilihat pemiliknya dan siapa pun yang memegang link review
        proyek itu (plus passcode, kalau diaktifkan). Desainer bisa mengganti link kapan saja, dan
        link lama langsung berhenti berlaku.
      </p>
    ),
  },
  {
    title: "Penyimpanan dan pihak pemroses",
    body: (
      <p>
        Data disimpan di Supabase (database, file, dan login) dan aplikasi dijalankan di Vercel.
        Keduanya memproses data atas nama SignOff. Gambar desain disimpan privat dan hanya dibuka
        lewat link sementara yang kedaluwarsa dalam 1 jam.
      </p>
    ),
  },
  {
    title: "Menghapus data",
    body: (
      <ul className="list-disc space-y-2 pl-5">
        <li>
          <strong>Desainer:</strong> hapus proyek dari dashboard, atau hapus seluruh akun di
          Pengaturan. Semua proyek, gambar, pin, dan komentar ikut terhapus permanen.
        </li>
        <li>
          <strong>Klien:</strong> kamu bisa menghapus komentarmu sendiri selama versinya belum
          di-ACC. Untuk menghapus data lain di sebuah proyek, hubungi desainer pemilik proyek
          tersebut.
        </li>
      </ul>
    ),
  },
];

export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-[#F3F3EF] text-[#141414]">
      <header className="border-b border-[#DFDFD8] px-4 py-3 sm:px-8">
        <Link
          href="/"
          className="inline-flex min-h-[44px] items-center"
          aria-label="SignOff, beranda"
        >
          <img src="/brand/signoff-lockup-light.svg" alt="SignOff" className="h-6 w-auto" />
        </Link>
      </header>
      <main className="mx-auto max-w-[68ch] px-4 py-10 sm:py-16">
        <h1 className="text-3xl font-bold tracking-[-0.02em] sm:text-4xl">Kebijakan privasi</h1>
        <p className="mt-3 text-[#52524E]">
          Ringkas dan apa adanya: data apa yang disimpan SignOff, untuk apa, dan cara menghapusnya.
        </p>
        {SECTIONS.map((s) => (
          <section key={s.title} className="mt-10">
            <h2 className="text-xl font-bold">{s.title}</h2>
            <div className="mt-3 leading-relaxed text-[#2A2A28]">{s.body}</div>
          </section>
        ))}
        <p className="mt-12 border-t border-[#DFDFD8] pt-6 text-sm text-[#52524E]">
          Kebijakan ini bisa diperbarui saat fiturnya berubah.
        </p>
      </main>
    </div>
  );
}
