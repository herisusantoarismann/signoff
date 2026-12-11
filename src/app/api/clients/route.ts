import { type NextRequest, NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { getAuthenticatedOwner } from "@/lib/security/actor";
import { generateShareToken } from "@/lib/security/guest-session";
import { handleApiError } from "@/lib/supabase/http";

export async function GET() {
  try {
    const owner = await getAuthenticatedOwner();
    if (!owner) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const admin = createAdminSupabaseClient();
    const { data, error } = await admin
      .from("clients")
      .select("id, name, company, email, portal_token, created_at")
      .eq("owner_id", owner.id)
      .order("created_at", { ascending: false });

    if (error) throw error;
    return NextResponse.json({ clients: data ?? [] });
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

    const name = typeof body.name === "string" ? body.name.trim().slice(0, 80) : "";
    if (!name) {
      return NextResponse.json(
        { error: "Nama klien wajib diisi (1–80 karakter)." },
        { status: 400 }
      );
    }
    const company =
      typeof body.company === "string" && body.company.trim()
        ? body.company.trim().slice(0, 80)
        : null;
    const email =
      typeof body.email === "string" && body.email.trim()
        ? body.email.trim().toLowerCase().slice(0, 254)
        : null;

    const admin = createAdminSupabaseClient();
    const { data: client, error } = await admin
      .from("clients")
      .insert({
        owner_id: owner.id,
        name,
        company,
        email,
        portal_token: generateShareToken(),
      })
      .select("id, name, company, email, portal_token, created_at")
      .single();

    if (error) throw error;
    return NextResponse.json({ client }, { status: 201 });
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

    const admin = createAdminSupabaseClient();

    // Assign or unlink a project to a client portal
    if (typeof body.assignProjectId === "string" && body.assignProjectId) {
      const targetClientId =
        typeof body.clientId === "string" && body.clientId ? body.clientId : null;

      if (targetClientId) {
        const { data: ownClient } = await admin
          .from("clients")
          .select("id")
          .eq("id", targetClientId)
          .eq("owner_id", owner.id)
          .maybeSingle();
        if (!ownClient) {
          return NextResponse.json({ error: "Klien tidak ditemukan." }, { status: 404 });
        }
      }

      const { data: proj, error: projErr } = await admin
        .from("projects")
        .update({ client_id: targetClientId })
        .eq("id", body.assignProjectId)
        .eq("owner_id", owner.id)
        .select("id, client_id")
        .maybeSingle();

      if (projErr) throw projErr;
      if (!proj) {
        return NextResponse.json({ error: "Proyek tidak ditemukan." }, { status: 404 });
      }
      return NextResponse.json({ assigned: proj });
    }

    const id = typeof body.id === "string" ? body.id : "";
    if (!id) {
      return NextResponse.json({ error: "ID klien wajib diisi." }, { status: 400 });
    }

    const updates: Record<string, unknown> = {};
    if (typeof body.name === "string") {
      const n = body.name.trim().slice(0, 80);
      if (!n)
        return NextResponse.json({ error: "Nama klien tidak boleh kosong." }, { status: 400 });
      updates.name = n;
    }
    if (body.company !== undefined) {
      updates.company =
        typeof body.company === "string" && body.company.trim()
          ? body.company.trim().slice(0, 80)
          : null;
    }
    if (body.email !== undefined) {
      updates.email =
        typeof body.email === "string" && body.email.trim()
          ? body.email.trim().toLowerCase().slice(0, 254)
          : null;
    }
    if (body.rotateToken === true) {
      updates.portal_token = generateShareToken();
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json({ error: "Tidak ada perubahan yang dikirim." }, { status: 400 });
    }

    const { data: updated, error } = await admin
      .from("clients")
      .update(updates)
      .eq("id", id)
      .eq("owner_id", owner.id)
      .select("id, name, company, email, portal_token, created_at")
      .maybeSingle();

    if (error) throw error;
    if (!updated) {
      return NextResponse.json({ error: "Klien tidak ditemukan." }, { status: 404 });
    }
    return NextResponse.json({ client: updated });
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
      return NextResponse.json({ error: "Parameter id klien wajib diisi." }, { status: 400 });
    }

    const admin = createAdminSupabaseClient();
    const { error } = await admin.from("clients").delete().eq("id", id).eq("owner_id", owner.id);

    if (error) throw error;
    return NextResponse.json({ deleted: id });
  } catch (err) {
    return handleApiError(err);
  }
}
