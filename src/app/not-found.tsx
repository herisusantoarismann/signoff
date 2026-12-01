import { NotFoundActions } from "@/components/molecules/NotFoundActions";

// Static on purpose: reading cookies here would make every route render on demand.
export default function NotFoundPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#F3F3EF] p-6 text-center text-[#141414]">
      <img
        src="/brand/signoff-mark.svg"
        alt=""
        aria-hidden="true"
        width={36}
        height={36}
        className="mb-4 h-9 w-9"
      />
      <h1 className="text-2xl font-bold tracking-tight">Halaman tidak ditemukan</h1>
      <p className="mt-2 max-w-md text-sm text-[#52524E]">
        Tautan yang kamu buka tidak tersedia atau sudah dipindahkan.
      </p>
      <NotFoundActions />
    </div>
  );
}
