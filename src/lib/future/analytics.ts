import type {
  ChangeOrderRecord,
  DesignVersionRecord,
  PinCategory,
  PinRecord,
  ProjectRecord,
} from "@/lib/domain/types";
import { normalizeContractConfig } from "@/lib/future/contract-quota";

export interface CategoryStat {
  category: PinCategory;
  count: number;
  sharePct: number;
}

export interface BusinessAnalyticsSummary {
  totalProjects: number;
  approvedProjects: number;
  activeProjects: number;
  avgDaysToApproval: number | null;
  avgRevisionRounds: number;
  totalSubmittedPins: number;
  outOfScopePins: number;
  outOfScopeSharePct: number;
  totalContractValueIdr: number;
  acceptedChangeOrderTotalIdr: number;
  topCategories: CategoryStat[];
}

const ALL_CATEGORIES: PinCategory[] = ["copy", "layout", "visual", "bug", "general"];

/**
 * Computes studio-level insights across an owner's projects from existing version/pin/change-order rows.
 */
export function computeBusinessAnalytics(params: {
  projects: Pick<ProjectRecord, "id" | "archived_at" | "contract_config">[];
  versions: Pick<
    DesignVersionRecord,
    "project_id" | "round_number" | "status" | "created_at" | "approved_at"
  >[];
  pins: Pick<PinRecord, "project_id" | "category" | "scope_status" | "submitted_at">[];
  changeOrders?: Pick<ChangeOrderRecord, "project_id" | "status" | "amount_idr">[];
}): BusinessAnalyticsSummary {
  const { projects, versions, pins, changeOrders = [] } = params;

  const totalProjects = projects.length;
  const activeProjects = projects.filter((p) => !p.archived_at).length;

  let approvedProjects = 0;
  const turnaroundDays: number[] = [];
  const maxRoundsPerProject: number[] = [];

  for (const proj of projects) {
    const pVersions = versions.filter((v) => v.project_id === proj.id);
    if (pVersions.length === 0) {
      maxRoundsPerProject.push(0);
      continue;
    }

    let minCreatedMs = Infinity;
    let approvedAtMs: number | null = null;
    let maxRound = 0;
    let hasApproved = false;

    for (const v of pVersions) {
      maxRound = Math.max(maxRound, Math.max(0, v.round_number ?? 0));
      const cMs = new Date(v.created_at).getTime();
      if (!Number.isNaN(cMs) && cMs < minCreatedMs) minCreatedMs = cMs;
      if (v.status === "approved") {
        hasApproved = true;
        if (v.approved_at) {
          const aMs = new Date(v.approved_at).getTime();
          if (!Number.isNaN(aMs)) approvedAtMs = aMs;
        }
      }
    }

    maxRoundsPerProject.push(maxRound);
    if (hasApproved) {
      approvedProjects++;
      if (approvedAtMs !== null && Number.isFinite(minCreatedMs) && approvedAtMs >= minCreatedMs) {
        turnaroundDays.push((approvedAtMs - minCreatedMs) / 86_400_000);
      }
    }
  }

  const avgDaysToApproval =
    turnaroundDays.length > 0
      ? Math.round((turnaroundDays.reduce((a, b) => a + b, 0) / turnaroundDays.length) * 10) / 10
      : null;

  const avgRevisionRounds =
    maxRoundsPerProject.length > 0
      ? Math.round(
          (maxRoundsPerProject.reduce((a, b) => a + b, 0) / maxRoundsPerProject.length) * 10
        ) / 10
      : 0;

  const submittedPins = pins.filter((p) => p.submitted_at !== null);
  const totalSubmittedPins = submittedPins.length;
  const outOfScopePins = submittedPins.filter((p) => p.scope_status === "out_of_scope").length;
  const outOfScopeSharePct =
    totalSubmittedPins > 0 ? Math.round((outOfScopePins / totalSubmittedPins) * 1000) / 10 : 0;

  const countsByCategory = new Map<PinCategory, number>();
  for (const cat of ALL_CATEGORIES) countsByCategory.set(cat, 0);
  for (const p of submittedPins) {
    const cat = ALL_CATEGORIES.includes(p.category) ? p.category : "general";
    countsByCategory.set(cat, (countsByCategory.get(cat) ?? 0) + 1);
  }

  const topCategories: CategoryStat[] = Array.from(countsByCategory.entries())
    .map(([category, count]) => ({
      category,
      count,
      sharePct: totalSubmittedPins > 0 ? Math.round((count / totalSubmittedPins) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.count - a.count);

  const totalContractValueIdr = projects.reduce((sum, p) => {
    const cfg = normalizeContractConfig(p.contract_config);
    return sum + (cfg?.contractAmountIdr ?? 0);
  }, 0);

  const acceptedChangeOrderTotalIdr = changeOrders
    .filter((c) => c.status === "accepted")
    .reduce((sum, c) => sum + Math.max(0, Number(c.amount_idr) || 0), 0);

  return {
    totalProjects,
    approvedProjects,
    activeProjects,
    avgDaysToApproval,
    avgRevisionRounds,
    totalSubmittedPins,
    outOfScopePins,
    outOfScopeSharePct,
    totalContractValueIdr,
    acceptedChangeOrderTotalIdr,
    topCategories,
  };
}
