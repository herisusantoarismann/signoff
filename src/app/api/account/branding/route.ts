import { type NextRequest, NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { getAuthenticatedOwner } from "@/lib/security/actor";
import { handleApiError } from "@/lib/supabase/http";
import { ALLOWED_UPLOAD_MIME, sniffImageMime } from "@/lib/upload/design-upload";
import {
  MAX_BRAND_LOGO_BYTES,
  buildWhiteLabelBranding,
  normalizeCustomDomain,
  normalizeHexColor,
} from "@/lib/branding/white-label";

interface BrandingRow {
  brand_logo_path?: string | null;
  brand_accent_color?: string | null;
  custom_domain?: string | null;
  hide_signoff_badge?: boolean | null;
}

async function signBrandLogo(
  admin: ReturnType<typeof createAdminSupabaseClient>,
  path: string | null | undefined
): Promise<string | null> {
  if (!path) return null;
  const { data } = await admin.storage.from("design-assets").createSignedUrl(path, 3600);
  return data?.signedUrl ?? null;
}

export async function GET() {
  try {
    const owner = await getAuthenticatedOwner();
    if (!owner) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const admin = createAdminSupabaseClient();
    const { data, error } = await admin
      .from("profiles")
      .select("brand_logo_path, brand_accent_color, custom_domain, hide_signoff_badge")
      .eq("id", owner.id)
      .maybeSingle();

    if (error) throw error;
    const row = (data ?? null) as BrandingRow | null;
    const signedUrl = await signBrandLogo(admin, row?.brand_logo_path);

    return NextResponse.json({
      branding: buildWhiteLabelBranding(row, signedUrl) ?? {
        brandLogoUrl: null,
        brandAccentColor: null,
        customDomain: null,
        hideSignoffBadge: false,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PUT(req: NextRequest) {
  try {
    const owner = await getAuthenticatedOwner();
    if (!owner) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "Payload JSON tidak valid." }, { status: 400 });
    }

    const updates: Record<string, unknown> = { id: owner.id };

    if (body.brandAccentColor !== undefined) {
      if (body.brandAccentColor === null || body.brandAccentColor === "") {
        updates.brand_accent_color = null;
      } else {
        const hex = normalizeHexColor(body.brandAccentColor);
        if (!hex) {
          return NextResponse.json(
            { error: "Warna aksen harus berformat hex #RRGGBB (mis. #0EA5E9)." },
            { status: 400 }
          );
        }
        updates.brand_accent_color = hex;
      }
    }

    if (body.customDomain !== undefined) {
      if (body.customDomain === null || body.customDomain === "") {
        updates.custom_domain = null;
      } else {
        const domain = normalizeCustomDomain(body.customDomain);
        if (!domain) {
          return NextResponse.json(
            { error: "Format custom domain tidak valid (mis. review.studio-kamu.id)." },
            { status: 400 }
          );
        }
        updates.custom_domain = domain;
      }
    }

    if (typeof body.hideSignoffBadge === "boolean") {
      updates.hide_signoff_badge = body.hideSignoffBadge;
    }

    const admin = createAdminSupabaseClient();

    if (body.removeLogo === true) {
      updates.brand_logo_path = null;
    } else if (typeof body.logoBase64 === "string" && body.logoBase64.trim()) {
      const b64 = body.logoBase64.replace(/^data:[^;]+;base64,/, "").trim();
      const bytes = new Uint8Array(Buffer.from(b64, "base64"));
      if (bytes.byteLength === 0 || bytes.byteLength > MAX_BRAND_LOGO_BYTES) {
        return NextResponse.json({ error: "Ukuran logo maksimal 512 KB." }, { status: 400 });
      }
      const mime = sniffImageMime(bytes);
      const ext = mime ? ALLOWED_UPLOAD_MIME[mime] : null;
      if (!mime || !ext) {
        return NextResponse.json(
          { error: "Logo harus berupa file PNG, JPG, atau WebP valid." },
          { status: 400 }
        );
      }
      const logoPath = `branding/${owner.id}/logo.${ext}`;
      const { error: upErr } = await admin.storage
        .from("design-assets")
        .upload(logoPath, bytes, { contentType: mime, upsert: true });
      if (upErr) throw upErr;
      updates.brand_logo_path = logoPath;
    }

    const { data, error } = await admin
      .from("profiles")
      .upsert(updates, { onConflict: "id" })
      .select("brand_logo_path, brand_accent_color, custom_domain, hide_signoff_badge")
      .single();

    if (error) throw error;
    const row = data as BrandingRow;
    const signedUrl = await signBrandLogo(admin, row.brand_logo_path);

    return NextResponse.json({
      branding: buildWhiteLabelBranding(row, signedUrl) ?? {
        brandLogoUrl: null,
        brandAccentColor: null,
        customDomain: null,
        hideSignoffBadge: false,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
