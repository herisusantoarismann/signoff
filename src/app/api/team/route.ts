import { randomBytes } from "node:crypto";
import { type NextRequest, NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { getAuthenticatedOwner } from "@/lib/security/actor";
import { handleApiError } from "@/lib/supabase/http";
import type { TeamRole } from "@/lib/domain/types";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ASSIGNABLE_ROLES = new Set<TeamRole>(["designer", "reviewer"]);

export async function GET() {
  try {
    const owner = await getAuthenticatedOwner();
    if (!owner) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const admin = createAdminSupabaseClient();
    const [{ data: members, error: membersErr }, { data: memberships }] = await Promise.all([
      admin
        .from("team_members")
        .select(
          "id, studio_owner_id, member_email, member_name, role, status, accepted_at, created_at"
        )
        .eq("studio_owner_id", owner.id)
        .neq("status", "revoked")
        .order("created_at", { ascending: false }),
      admin
        .from("team_members")
        .select("id, studio_owner_id, member_user_id, member_email, role, status")
        .neq("status", "revoked"),
    ]);

    if (membersErr) throw membersErr;

    const emailNorm = owner.email?.trim().toLowerCase() ?? "";
    const joinedStudios = (memberships ?? []).filter(
      (m) =>
        m.studio_owner_id !== owner.id &&
        (m.member_user_id === owner.id ||
          (emailNorm && String(m.member_email).toLowerCase() === emailNorm))
    );

    let sharedProjects: {
      id: string;
      title: string;
      client_name: string | null;
      share_token: string;
      team_role: TeamRole;
    }[] = [];

    if (joinedStudios.length > 0) {
      const studioIds = [...new Set(joinedStudios.map((s) => s.studio_owner_id as string))];
      const roleByStudio = new Map<string, TeamRole>(
        joinedStudios.map((s) => [s.studio_owner_id as string, s.role as TeamRole])
      );
      const { data: projs } = await admin
        .from("projects")
        .select("id, owner_id, title, client_name, share_token, archived_at")
        .in("owner_id", studioIds)
        .is("archived_at", null)
        .order("created_at", { ascending: false });

      sharedProjects = (projs ?? []).map((p) => ({
        id: p.id as string,
        title: p.title as string,
        client_name: (p.client_name as string | null) ?? null,
        share_token: p.share_token as string,
        team_role: roleByStudio.get(p.owner_id as string) ?? "reviewer",
      }));
    }

    return NextResponse.json({
      members: members ?? [],
      sharedProjects,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const owner = await getAuthenticatedOwner();
    if (!owner) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "Payload JSON tidak valid." }, { status: 400 });
    }

    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    if (!email || email.length > 254 || !EMAIL_RE.test(email)) {
      return NextResponse.json({ error: "Alamat email anggota tim tidak valid." }, { status: 400 });
    }
    if (owner.email && email === owner.email.trim().toLowerCase()) {
      return NextResponse.json({ error: "Kamu sudah menjadi Owner studio ini." }, { status: 400 });
    }

    const role = (typeof body.role === "string" ? body.role.trim().toLowerCase() : "") as TeamRole;
    if (!ASSIGNABLE_ROLES.has(role)) {
      return NextResponse.json(
        { error: "Peran anggota harus 'designer' atau 'reviewer'." },
        { status: 400 }
      );
    }

    const memberName =
      typeof body.name === "string" && body.name.trim() ? body.name.trim().slice(0, 80) : null;
    const inviteToken = randomBytes(18).toString("base64url");

    const admin = createAdminSupabaseClient();
    const { data: member, error } = await admin
      .from("team_members")
      .upsert(
        {
          studio_owner_id: owner.id,
          member_email: email,
          member_name: memberName,
          role,
          invite_token: inviteToken,
          status: "pending",
        },
        { onConflict: "studio_owner_id,member_email" }
      )
      .select("id, member_email, member_name, role, status, invite_token, created_at")
      .single();

    if (error) throw error;
    return NextResponse.json({ member }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const owner = await getAuthenticatedOwner();
    if (!owner) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "Payload JSON tidak valid." }, { status: 400 });
    }

    const id = typeof body.id === "string" ? body.id : "";
    const role = (typeof body.role === "string" ? body.role.trim().toLowerCase() : "") as TeamRole;
    if (!id || !ASSIGNABLE_ROLES.has(role)) {
      return NextResponse.json(
        { error: "ID anggota dan peran ('designer' | 'reviewer') wajib valid." },
        { status: 400 }
      );
    }

    const admin = createAdminSupabaseClient();
    const { data: member, error } = await admin
      .from("team_members")
      .update({ role })
      .eq("id", id)
      .eq("studio_owner_id", owner.id)
      .select("id, member_email, member_name, role, status, created_at")
      .maybeSingle();

    if (error) throw error;
    if (!member) {
      return NextResponse.json({ error: "Anggota tim tidak ditemukan." }, { status: 404 });
    }
    return NextResponse.json({ member });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const owner = await getAuthenticatedOwner();
    if (!owner) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const id = new URL(req.url).searchParams.get("id")?.trim() ?? "";
    if (!id) {
      return NextResponse.json({ error: "Parameter id anggota tim wajib diisi." }, { status: 400 });
    }

    const admin = createAdminSupabaseClient();
    const { error } = await admin
      .from("team_members")
      .delete()
      .eq("id", id)
      .eq("studio_owner_id", owner.id);

    if (error) throw error;
    return NextResponse.json({ removed: id });
  } catch (err) {
    return handleApiError(err);
  }
}
