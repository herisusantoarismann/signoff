import "server-only";
import { NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import {
  getAuthenticatedOwner,
  resolveProjectTeamRole,
  teamRoleAtLeast,
} from "@/lib/security/actor";
import { PolicyError } from "@/lib/future/revision-policy";
import type { ProjectRecord, TeamRole } from "@/lib/domain/types";

export function handleApiError(err: unknown) {
  if (err instanceof PolicyError) {
    return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
  }
  // Never echo raw database/library errors to the browser; log them server-side instead.
  console.error("[api] unexpected error", err);
  return NextResponse.json({ error: "Terjadi kesalahan server. Coba lagi." }, { status: 500 });
}

export async function requireOwnerProject(
  projectId: string,
  minRole: TeamRole = "owner"
): Promise<
  | {
      owner: NonNullable<Awaited<ReturnType<typeof getAuthenticatedOwner>>>;
      project: ProjectRecord;
      teamRole: TeamRole;
    }
  | { response: NextResponse }
> {
  const owner = await getAuthenticatedOwner();
  if (!owner) {
    return { response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }

  const admin = createAdminSupabaseClient();
  const { data: ownedProject } = await admin
    .from("projects")
    .select("*")
    .eq("id", projectId)
    .eq("owner_id", owner.id)
    .maybeSingle();

  if (ownedProject) {
    return { owner, project: ownedProject as ProjectRecord, teamRole: "owner" };
  }

  if (minRole === "owner") {
    return { response: NextResponse.json({ error: "Proyek tidak ditemukan" }, { status: 404 }) };
  }

  const { data: project } = await admin
    .from("projects")
    .select("*")
    .eq("id", projectId)
    .maybeSingle();

  if (!project) {
    return { response: NextResponse.json({ error: "Proyek tidak ditemukan" }, { status: 404 }) };
  }

  const typedProject = project as ProjectRecord;
  const teamRole = await resolveProjectTeamRole(typedProject.owner_id, owner.id, owner.email);
  if (!teamRole) {
    return { response: NextResponse.json({ error: "Proyek tidak ditemukan" }, { status: 404 }) };
  }
  if (!teamRoleAtLeast(teamRole, minRole)) {
    return {
      response: NextResponse.json(
        {
          error: "Peran tim kamu tidak memiliki izin untuk aksi ini.",
          code: "TEAM_ROLE_FORBIDDEN",
        },
        { status: 403 }
      ),
    };
  }

  return { owner, project: typedProject, teamRole };
}

/**
 * Removes every Storage object of a project: the files referenced by frames AND anything else
 * under `projects/{projectId}/versions/*` (e.g. images from an upload that was abandoned before
 * it was finalized), so deleted projects never keep using the free-tier quota.
 */
export async function deleteProjectStoragePrefix(projectId: string): Promise<void> {
  const admin = createAdminSupabaseClient();
  const bucket = admin.storage.from("design-assets");

  const { data: frames } = await admin
    .from("design_frames")
    .select("image_path")
    .eq("project_id", projectId);
  const paths = new Set((frames ?? []).map((f) => f.image_path as string).filter(Boolean));

  const versionsRoot = `projects/${projectId}/versions`;
  const { data: versionFolders } = await bucket.list(versionsRoot, { limit: 1000 });
  for (const folder of versionFolders ?? []) {
    if (folder.id) continue; // a file directly under versions/ (not expected); folders have id null
    const prefix = `${versionsRoot}/${folder.name}`;
    const { data: files } = await bucket.list(prefix, { limit: 1000 });
    for (const file of files ?? []) {
      if (file.id) paths.add(`${prefix}/${file.name}`);
    }
  }

  const all = [...paths];
  for (let i = 0; i < all.length; i += 500) {
    const { error } = await bucket.remove(all.slice(i, i + 500));
    if (error) throw new Error(`Gagal menghapus file Storage: ${error.message}`);
  }
}
