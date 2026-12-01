import "server-only";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import type { ReviewMetadataProject } from "./review-metadata";

/**
 * Loads strictly non-sensitive metadata for `/r/[token]` link previews (WhatsApp/OpenGraph).
 * Never returns design frame paths, signed URLs, pins, or passcode flags.
 * Callers must check `isSupabaseAdminConfigured()` and handle transient DB errors.
 */
export async function fetchSafeReviewPreviewInfo(
  token: string
): Promise<ReviewMetadataProject | null> {
  const admin = createAdminSupabaseClient();
  const { data: project } = await admin
    .from("projects")
    .select("title, owner_id, archived_at")
    .eq("share_token", token)
    .maybeSingle();

  if (!project) return null;
  if (project.archived_at) {
    return { title: project.title, archived: true };
  }

  const { data: profile } = await admin
    .from("profiles")
    .select("studio_name")
    .eq("id", project.owner_id)
    .maybeSingle();

  return {
    title: project.title,
    studioName: profile?.studio_name ?? null,
    archived: false,
  };
}
