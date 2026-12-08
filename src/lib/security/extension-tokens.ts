import "server-only";
import crypto from "node:crypto";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

const EXTENSION_TOKEN_PREFIX = "sgo_ext_";

export function generateExtensionToken(): string {
  return `${EXTENSION_TOKEN_PREFIX}${crypto.randomBytes(24).toString("hex")}`;
}

export function hashExtensionToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken.trim()).digest("hex");
}

export interface AuthenticatedExtensionOwner {
  tokenId: string;
  ownerId: string;
  studioName: string | null;
}

export async function authenticateExtensionBearer(
  authHeader: string | null
): Promise<AuthenticatedExtensionOwner | null> {
  if (!authHeader) return null;
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  const rawToken = match?.[1]?.trim() ?? "";
  if (!rawToken.startsWith(EXTENSION_TOKEN_PREFIX) || rawToken.length < 24) {
    return null;
  }

  const hash = hashExtensionToken(rawToken);
  const admin = createAdminSupabaseClient();
  const { data: tokenRow } = await admin
    .from("owner_api_tokens")
    .select("id, owner_id, revoked_at")
    .eq("token_hash", hash)
    .maybeSingle();

  if (!tokenRow || tokenRow.revoked_at) return null;

  await admin
    .from("owner_api_tokens")
    .update({ last_used_at: new Date().toISOString() })
    .eq("id", tokenRow.id);

  const { data: profile } = await admin
    .from("profiles")
    .select("studio_name")
    .eq("id", tokenRow.owner_id)
    .maybeSingle();

  return {
    tokenId: tokenRow.id,
    ownerId: tokenRow.owner_id,
    studioName: profile?.studio_name ?? null,
  };
}
