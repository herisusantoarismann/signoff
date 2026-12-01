"use client";

import type { createBrowserSupabaseClient } from "./client";

export type BrowserSupabaseClient = NonNullable<ReturnType<typeof createBrowserSupabaseClient>>;

/**
 * Loads the Supabase browser SDK (~75 kB) only when a page actually needs it (a sign-in, a
 * realtime subscription, an upload), so it is not part of any page's first-load JavaScript.
 * Returns null when Supabase is not configured.
 */
export async function loadBrowserSupabaseClient(): Promise<BrowserSupabaseClient | null> {
  const { createBrowserSupabaseClient } = await import("./client");
  return createBrowserSupabaseClient();
}
