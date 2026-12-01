"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { hasSupabaseAuthCookie } from "@/lib/supabase/auth-cookie";

/**
 * 404 actions: "Beranda" for everyone, "Buka Dashboard" only for a signed-in owner (SCREENS G05).
 * Decided in the browser so the 404 page (and every route that uses it as its boundary) can stay
 * static instead of reading cookies on the server.
 */
export function NotFoundActions() {
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    try {
      setSignedIn(hasSupabaseAuthCookie(document.cookie));
    } catch {
      // Cookie access blocked: show the signed-out actions.
    }
  }, []);

  return (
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
  );
}
