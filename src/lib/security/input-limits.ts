import "server-only";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { PolicyError } from "@/lib/future/revision-policy";

/** Longest comment body accepted (pin first comment, reply, or edit). */
export const MAX_COMMENT_LENGTH = 2000;

/** Pins + comments one guest may create per minute before being slowed down. */
export const MAX_GUEST_WRITES_PER_MINUTE = 20;

/** Trims a comment and rejects empty or over-long text. Returns the cleaned text. */
export function cleanCommentBody(raw: unknown): string {
  const text = typeof raw === "string" ? raw.trim() : "";
  if (!text) {
    throw new PolicyError("EMPTY_COMMENT", "Komentar tidak boleh kosong.", 400);
  }
  if (text.length > MAX_COMMENT_LENGTH) {
    throw new PolicyError(
      "COMMENT_TOO_LONG",
      `Komentar terlalu panjang (maksimal ${MAX_COMMENT_LENGTH} karakter).`,
      400
    );
  }
  return text;
}

/**
 * Keeps only the viewport snapshot fields the product uses, with bounded lengths.
 * Anything else a client sends in `clientMeta` is dropped instead of stored.
 */
export function sanitizeClientMeta(
  raw: unknown
): { viewport?: string; userAgentShort?: string } | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const src = raw as Record<string, unknown>;
  const out: { viewport?: string; userAgentShort?: string } = {};
  if (typeof src.viewport === "string" && src.viewport.trim()) {
    out.viewport = src.viewport.trim().slice(0, 40);
  }
  if (typeof src.userAgentShort === "string" && src.userAgentShort.trim()) {
    out.userAgentShort = src.userAgentShort.trim().slice(0, 80);
  }
  return Object.keys(out).length > 0 ? out : null;
}

/**
 * Slows down a guest who creates too many pins/comments in a short time, so one share link
 * cannot be used to fill the free-tier database. Owners are not limited.
 */
export async function assertGuestNotFlooding(projectId: string, guestId: string): Promise<void> {
  const admin = createAdminSupabaseClient();
  const since = new Date(Date.now() - 60 * 1000).toISOString();
  const [{ count: pinCount }, { count: commentCount }] = await Promise.all([
    admin
      .from("pins")
      .select("id", { count: "exact", head: true })
      .eq("project_id", projectId)
      .eq("author_session_id", guestId)
      .gte("created_at", since),
    admin
      .from("pin_comments")
      .select("id", { count: "exact", head: true })
      .eq("project_id", projectId)
      .eq("author_session_id", guestId)
      .gte("created_at", since),
  ]);
  if ((pinCount ?? 0) + (commentCount ?? 0) >= MAX_GUEST_WRITES_PER_MINUTE) {
    throw new PolicyError(
      "SLOW_DOWN",
      "Terlalu banyak feedback dalam satu menit. Tunggu sebentar lalu coba lagi.",
      429
    );
  }
}
