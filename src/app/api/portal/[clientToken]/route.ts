import { type NextRequest, NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { buildWhiteLabelBranding } from "@/lib/branding/white-label";
import { handleApiError } from "@/lib/supabase/http";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ clientToken: string }> }
) {
  try {
    const { clientToken } = await context.params;
    const admin = createAdminSupabaseClient();

    const { data: client } = await admin
      .from("clients")
      .select("id, owner_id, name, company, portal_token, created_at")
      .eq("portal_token", clientToken)
      .maybeSingle();

    if (!client) {
      return NextResponse.json(
        { error: "Link Portal Klien tidak valid atau sudah dinonaktifkan." },
        { status: 404 }
      );
    }

    const [{ data: profile }, { data: projects }] = await Promise.all([
      admin
        .from("profiles")
        .select(
          "studio_name, brand_logo_path, brand_accent_color, custom_domain, hide_signoff_badge"
        )
        .eq("id", client.owner_id)
        .maybeSingle(),
      admin
        .from("projects")
        .select("id, title, share_token, passcode_hash, review_due_at, archived_at, created_at")
        .eq("client_id", client.id)
        .order("created_at", { ascending: false }),
    ]);

    const logoPath =
      (profile as { brand_logo_path?: string | null } | null)?.brand_logo_path ?? null;
    const signedLogoUrl = logoPath
      ? ((await admin.storage.from("design-assets").createSignedUrl(logoPath, 3600)).data
          ?.signedUrl ?? null)
      : null;
    const branding = buildWhiteLabelBranding(profile ?? null, signedLogoUrl);

    const projectList = (projects ?? []) as {
      id: string;
      title: string;
      share_token: string;
      passcode_hash: string | null;
      review_due_at: string | null;
      archived_at: string | null;
      created_at: string;
    }[];
    const projectIds = projectList.map((p) => p.id);

    let versions: {
      id: string;
      project_id: string;
      version_number: number;
      label: string;
      status: string;
      approved_by_name: string | null;
      approved_at: string | null;
      created_at: string;
    }[] = [];
    let changeOrders: {
      id: string;
      project_id: string;
      title: string;
      amount_idr: number;
      status: string;
      created_at: string;
    }[] = [];
    let paymentInvoices: {
      id: string;
      project_id: string;
      title: string;
      amount_idr: number;
      status: string;
      payment_url: string | null;
      paid_at: string | null;
      created_at: string;
    }[] = [];

    if (projectIds.length > 0) {
      const [verRes, coRes, invRes] = await Promise.all([
        admin
          .from("design_versions")
          .select(
            "id, project_id, version_number, label, status, approved_by_name, approved_at, created_at"
          )
          .in("project_id", projectIds)
          .order("version_number", { ascending: false }),
        admin
          .from("change_orders")
          .select("id, project_id, title, amount_idr, status, created_at")
          .in("project_id", projectIds)
          .order("created_at", { ascending: false }),
        admin
          .from("payment_invoices")
          .select("id, project_id, title, amount_idr, status, payment_url, paid_at, created_at")
          .in("project_id", projectIds)
          .order("created_at", { ascending: false }),
      ]);
      versions = (verRes.data ?? []) as typeof versions;
      changeOrders = ((coRes.data ?? []) as typeof changeOrders).map((c) => ({
        ...c,
        amount_idr: Number(c.amount_idr) || 0,
      }));
      paymentInvoices = ((invRes.data ?? []) as typeof paymentInvoices).map((inv) => ({
        ...inv,
        amount_idr: Number(inv.amount_idr) || 0,
      }));
    }

    const portalProjects = projectList.map((p) => {
      const pVersions = versions.filter((v) => v.project_id === p.id);
      const latestVersion = pVersions[0] ?? null;
      const approvedVersions = pVersions.filter((v) => v.status === "approved");
      return {
        id: p.id,
        title: p.title,
        share_token: p.share_token,
        has_passcode: Boolean(p.passcode_hash),
        review_due_at: p.review_due_at,
        archived_at: p.archived_at,
        created_at: p.created_at,
        latest_version: latestVersion,
        approved_versions: approvedVersions,
      };
    });

    return NextResponse.json({
      client: {
        id: client.id,
        name: client.name,
        company: client.company,
      },
      studioName: profile?.studio_name ?? null,
      ...(branding ? { branding } : {}),
      projects: portalProjects,
      changeOrders,
      paymentInvoices,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
