import type { WhiteLabelBranding } from "@/lib/domain/types";

const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;
const DOMAIN_RE = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/i;

export const MAX_BRAND_LOGO_BYTES = 512 * 1024;

export function normalizeHexColor(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return HEX_COLOR_RE.test(trimmed) ? trimmed.toUpperCase() : null;
}

export function normalizeCustomDomain(value: unknown): string | null {
  if (typeof value !== "string") return null;
  let cleaned = value.trim().toLowerCase();
  if (!cleaned) return null;
  cleaned =
    cleaned
      .replace(/^https?:\/\//, "")
      .split("/")[0]
      ?.split(":")[0] ?? "";
  return DOMAIN_RE.test(cleaned) ? cleaned : null;
}

export function buildWhiteLabelBranding(
  row: {
    brand_logo_path?: string | null;
    brand_accent_color?: string | null;
    custom_domain?: string | null;
    hide_signoff_badge?: boolean | null;
  } | null,
  signedLogoUrl?: string | null
): WhiteLabelBranding | undefined {
  if (!row) return undefined;
  const brandLogoUrl = signedLogoUrl || null;
  const brandAccentColor = row.brand_accent_color ?? null;
  const customDomain = row.custom_domain ?? null;
  const hideSignoffBadge = Boolean(row.hide_signoff_badge);
  if (!brandLogoUrl && !brandAccentColor && !customDomain && !hideSignoffBadge) {
    return undefined;
  }
  return {
    brandLogoUrl,
    brandAccentColor,
    customDomain,
    hideSignoffBadge,
  };
}
