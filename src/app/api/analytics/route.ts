import { NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { computeBusinessAnalytics } from "@/lib/future/analytics";
import { getAuthenticatedOwner } from "@/lib/security/actor";
import { handleApiError } from "@/lib/supabase/http";
import type {
  ChangeOrderRecord,
  DesignVersionRecord,
  PinRecord,
  ProjectRecord,
} from "@/lib/domain/types";

export async function GET() {
  try {
    const owner = await getAuthenticatedOwner();
    if (!owner) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const admin = createAdminSupabaseClient();
    const { data: projects, error } = await admin
      .from("projects")
      .select("id, archived_at, contract_config")
      .eq("owner_id", owner.id);

    if (error) throw error;

    const projectList = (projects ?? []) as Pick<
      ProjectRecord,
      "id" | "archived_at" | "contract_config"
    >[];
    const projectIds = projectList.map((p) => p.id);

    if (projectIds.length === 0) {
      return NextResponse.json({
        analytics: computeBusinessAnalytics({
          projects: [],
          versions: [],
          pins: [],
          changeOrders: [],
        }),
      });
    }

    const [versionsRes, pinsRes, coRes] = await Promise.all([
      admin
        .from("design_versions")
        .select("project_id, round_number, status, created_at, approved_at")
        .in("project_id", projectIds),
      admin
        .from("pins")
        .select("project_id, category, scope_status, submitted_at")
        .in("project_id", projectIds),
      admin
        .from("change_orders")
        .select("project_id, status, amount_idr")
        .in("project_id", projectIds),
    ]);

    const analytics = computeBusinessAnalytics({
      projects: projectList,
      versions: (versionsRes.data ?? []) as Pick<
        DesignVersionRecord,
        "project_id" | "round_number" | "status" | "created_at" | "approved_at"
      >[],
      pins: (pinsRes.data ?? []) as Pick<
        PinRecord,
        "project_id" | "category" | "scope_status" | "submitted_at"
      >[],
      changeOrders: (coRes.data ?? []) as Pick<
        ChangeOrderRecord,
        "project_id" | "status" | "amount_idr"
      >[],
    });

    return NextResponse.json({ analytics });
  } catch (err) {
    return handleApiError(err);
  }
}
