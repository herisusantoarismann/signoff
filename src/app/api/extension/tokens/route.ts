import { type NextRequest, NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { getAuthenticatedOwner } from "@/lib/security/actor";
import { generateExtensionToken, hashExtensionToken } from "@/lib/security/extension-tokens";
import { handleApiError } from "@/lib/supabase/http";
import { isUuid } from "@/lib/upload/design-upload";

export async function GET() {
  try {
    const owner = await getAuthenticatedOwner();
    if (!owner) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const admin = createAdminSupabaseClient();
    const { data, error } = await admin
      .from("owner_api_tokens")
      .select("id, label, last_used_at, created_at")
      .eq("owner_id", owner.id)
      .is("revoked_at", null)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return NextResponse.json({ tokens: data ?? [] });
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
    const body = await req.json().catch(() => ({}));
    const rawLabel = typeof body?.label === "string" ? body.label.trim() : "";
    const label = (rawLabel || "Chrome Extension").slice(0, 60);

    const plaintextToken = generateExtensionToken();
    const tokenHash = hashExtensionToken(plaintextToken);

    const admin = createAdminSupabaseClient();
    const { data, error } = await admin
      .from("owner_api_tokens")
      .insert({
        owner_id: owner.id,
        label,
        token_hash: tokenHash,
      })
      .select("id, label, last_used_at, created_at")
      .single();

    if (error) throw error;
    return NextResponse.json({ token: data, plaintextToken }, { status: 201 });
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
    const idParam = new URL(req.url).searchParams.get("id");
    const body = await req.json().catch(() => null);
    const id = idParam ?? body?.id;
    if (!isUuid(id)) {
      return NextResponse.json({ error: "Token ID tidak valid." }, { status: 400 });
    }

    const admin = createAdminSupabaseClient();
    const { data, error } = await admin
      .from("owner_api_tokens")
      .update({ revoked_at: new Date().toISOString() })
      .eq("id", id)
      .eq("owner_id", owner.id)
      .is("revoked_at", null)
      .select("id")
      .maybeSingle();
    if (error) throw error;
    if (!data) {
      return NextResponse.json({ error: "Token tidak ditemukan." }, { status: 404 });
    }
    return NextResponse.json({ revoked: true, id: data.id });
  } catch (err) {
    return handleApiError(err);
  }
}
