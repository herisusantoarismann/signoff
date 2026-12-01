import "server-only";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

/** Uploads younger than this are left alone: the owner may still be finishing them. */
export const ORPHAN_MIN_AGE_MS = 24 * 60 * 60 * 1000;

/**
 * Removes images that were uploaded straight to Storage but never finalized into a version
 * (the owner closed the tab, lost the network, or finalize was rejected after a partial upload).
 * They sit in `projects/{projectId}/versions/{versionId}/` where `versionId` has no
 * `design_versions` row. Only files older than 24 hours are removed.
 */
export async function cleanupOrphanUploads(
  now = Date.now()
): Promise<{ removed: number; scannedProjects: number }> {
  const admin = createAdminSupabaseClient();
  const bucket = admin.storage.from("design-assets");

  const [{ data: projects, error: pErr }, { data: versions, error: vErr }] = await Promise.all([
    admin.from("projects").select("id"),
    admin.from("design_versions").select("id"),
  ]);
  if (pErr) throw pErr;
  if (vErr) throw vErr;

  const knownVersionIds = new Set(((versions ?? []) as { id: string }[]).map((v) => v.id));
  const toRemove: string[] = [];

  for (const { id: projectId } of (projects ?? []) as { id: string }[]) {
    const root = `projects/${projectId}/versions`;
    const { data: folders } = await bucket.list(root, { limit: 1000 });
    for (const folder of folders ?? []) {
      if (folder.id || knownVersionIds.has(folder.name)) continue; // a file, or a real version
      const prefix = `${root}/${folder.name}`;
      const { data: files } = await bucket.list(prefix, { limit: 1000 });
      for (const file of files ?? []) {
        const created = file.created_at ? Date.parse(file.created_at) : NaN;
        if (file.id && Number.isFinite(created) && now - created >= ORPHAN_MIN_AGE_MS) {
          toRemove.push(`${prefix}/${file.name}`);
        }
      }
    }
  }

  for (let i = 0; i < toRemove.length; i += 500) {
    const { error } = await bucket.remove(toRemove.slice(i, i + 500));
    if (error) throw error;
  }

  return { removed: toRemove.length, scannedProjects: (projects ?? []).length };
}
