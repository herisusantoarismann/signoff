"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { hasSupabaseAuthCookie } from "@/lib/supabase/auth-cookie";

interface LandingAuthLinkProps {
  guestHref?: string;
  authedHref?: string;
  guestLabel: string;
  authedLabel: string;
  className: string;
}

/**
 * Checks for a Supabase SSR session cookie client-side without bundling @supabase/supabase-js (~70 kB)
 * onto the public landing page, keeping First Load JS minimal and HTML statically cacheable.
 */
export function LandingAuthLink({
  guestHref = "/login",
  authedHref = "/dashboard",
  guestLabel,
  authedLabel,
  className,
}: LandingAuthLinkProps) {
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    try {
      if (hasSupabaseAuthCookie(document.cookie)) {
        setSignedIn(true);
      }
    } catch {
      // Ignore storage/cookie read restrictions
    }
  }, []);

  return (
    <Link href={signedIn ? authedHref : guestHref} className={className}>
      {signedIn ? authedLabel : guestLabel}
    </Link>
  );
}
