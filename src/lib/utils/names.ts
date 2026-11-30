/**
 * Normalises a typed name for the ACC "retype your name" check, so equivalent spellings match:
 * any dash (‐ - ‒ – — ― −) counts as "-", runs of whitespace collapse, case is ignored,
 * and compatibility characters are folded (NFKC). Used by both the dialog and the server.
 */
export function normalizeConfirmName(raw: string): string {
  return raw
    .normalize("NFKC")
    .replace(/[‐-―−﹘﹣－]/g, "-")
    .replace(/\s*-\s*/g, " - ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export function confirmNameMatches(typed: string, expected: string): boolean {
  const a = normalizeConfirmName(typed);
  return a.length > 0 && a === normalizeConfirmName(expected);
}
