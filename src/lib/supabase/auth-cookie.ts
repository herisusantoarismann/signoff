/**
 * True when the browser holds a Supabase SSR session cookie (`sb-<ref>-auth-token`, possibly
 * chunked as `.0`, `.1`). A cheap hint for UI only (which link to show); the server still
 * verifies the session on every protected request.
 */
export function hasSupabaseAuthCookie(cookieString: string): boolean {
  return /(?:^|;\s*)sb-[a-z0-9]+-auth-token(?:\.\d+)?=/i.test(cookieString);
}
