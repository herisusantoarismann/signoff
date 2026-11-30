import Link from "next/link";
import { createServerSupabaseClient } from "@/lib/supabase/server";

async function isSignedIn(): Promise<boolean> {
  try {
    const supabase = await createServerSupabaseClient();
    if (!supabase) return false;
    const { data } = await supabase.auth.getUser();
    return Boolean(data.user);
  } catch {
    return false;
  }
}

export default async function NotFoundPage() {
  // SCREENS G05: offer the dashboard only to a signed-in owner.
  const signedIn = await isSignedIn();

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#F3F3EF] p-6 text-center text-[#141414]">
      <img src="/brand/signoff-mark.svg" alt="" aria-hidden="true" className="mb-4 h-9 w-9" />
      <h1 className="text-2xl font-bold tracking-tight">Halaman tidak ditemukan</h1>
      <p className="mt-2 max-w-md text-sm text-[#52524E]">
        Tautan yang kamu buka tidak tersedia atau sudah dipindahkan.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <Link
          href="/"
          className={`inline-flex min-h-[44px] items-center rounded px-4 text-sm font-semibold ${
            signedIn
              ? "border border-[#C9C9C0] bg-white text-[#141414] hover:bg-[#FAFAF8]"
              : "bg-[#141414] text-[#F3F3EF] hover:bg-neutral-800"
          }`}
        >
          Beranda
        </Link>
        {signedIn && (
          <Link
            href="/dashboard"
            className="inline-flex min-h-[44px] items-center rounded bg-[#141414] px-4 text-sm font-semibold text-[#F3F3EF] hover:bg-neutral-800"
          >
            Buka Dashboard
          </Link>
        )}
      </div>
    </div>
  );
}
