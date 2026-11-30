const DEFAULT_AUTH_REDIRECT = "/dashboard";

/**
 * Validates post-auth redirect paths so only relative same-origin paths are accepted.
 * Rejects protocol-relative URLs (`//evil.com`), backslash tricks (`/\evil.com`), and full URLs.
 */
export function sanitizeNextPath(rawNext: string | null | undefined): string {
  if (!rawNext) return DEFAULT_AUTH_REDIRECT;
  const trimmed = rawNext.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.startsWith("/\\")) {
    return DEFAULT_AUTH_REDIRECT;
  }
  try {
    const parsed = new URL(trimmed, "https://signoff.local");
    if (parsed.origin !== "https://signoff.local") {
      return DEFAULT_AUTH_REDIRECT;
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return DEFAULT_AUTH_REDIRECT;
  }
}
