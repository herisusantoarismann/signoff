import "server-only";
import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { guestCookieName, verifyGuestToken } from "@/lib/security/guest-session";
import { normalizeContractConfig } from "@/lib/future/contract-quota";
import { normalizeLocale } from "@/lib/i18n";
import { buildWhiteLabelBranding } from "@/lib/branding/white-label";
import type {
  ChangeOrderRecord,
  ConceptVoteSummary,
  DesignFrameRecord,
  DesignVersionRecord,
  PaymentInvoiceRecord,
  PaymentProvider,
  PaymentTrack,
  PinCommentRecord,
  PinRecord,
  ProjectActivityRecord,
  ProjectRecord,
  PublicPaymentOption,
  ReviewActor,
  ReviewBundle,
  TeamRole,
} from "@/lib/domain/types";

const TEAM_ROLE_RANK: Record<TeamRole, number> = {
  owner: 3,
  designer: 2,
  reviewer: 1,
};

export function teamRoleAtLeast(actual: TeamRole | undefined, required: TeamRole): boolean {
  const rank = actual ? TEAM_ROLE_RANK[actual] : TEAM_ROLE_RANK.owner;
  return rank >= TEAM_ROLE_RANK[required];
}

/**
 * Resolves the authenticated user's team role on a studio project when they are not the owner.
 * Auto-activates matching email invitations transparently on first access.
 */
export async function resolveProjectTeamRole(
  studioOwnerId: string,
  userId: string,
  userEmail: string | null
): Promise<TeamRole | null> {
  if (studioOwnerId === userId) return "owner";

  const admin = createAdminSupabaseClient();
  const { data } = await admin
    .from("team_members")
    .select("id, member_user_id, member_email, role, status")
    .eq("studio_owner_id", studioOwnerId);

  const rows = (data ?? []) as {
    id: string;
    member_user_id: string | null;
    member_email: string;
    role: TeamRole;
    status: string;
  }[];
  const emailNorm = userEmail?.trim().toLowerCase() ?? "";
  const matched = rows.find(
    (r) =>
      r.status !== "revoked" &&
      (r.member_user_id === userId || (emailNorm && r.member_email.toLowerCase() === emailNorm))
  );
  if (!matched) return null;

  if (!matched.member_user_id || matched.status === "pending") {
    try {
      await admin
        .from("team_members")
        .update({
          member_user_id: userId,
          status: "active",
          accepted_at: new Date().toISOString(),
        })
        .eq("id", matched.id);
    } catch {
      // Non-fatal: next login or request retries activation
    }
  }
  return matched.role;
}

/**
 * Client IP for rate limiting. Prefers headers the hosting platform sets itself
 * (`x-vercel-forwarded-for`, `x-real-ip`) over `x-forwarded-for`, whose first entry
 * a client can forge when no trusted proxy rewrites it.
 */
export function getRequestIp(req: NextRequest): string {
  const platform = req.headers.get("x-vercel-forwarded-for") || req.headers.get("x-real-ip");
  if (platform) return platform.split(",")[0]?.trim() || "unknown";
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0]?.trim() || "unknown";
  return "unknown";
}

export async function getAuthenticatedOwner(): Promise<{
  id: string;
  email: string | null;
  studioName: string | null;
} | null> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) return null;
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const admin = createAdminSupabaseClient();
  const { data: profile } = await admin
    .from("profiles")
    .select("studio_name")
    .eq("id", user.id)
    .maybeSingle();

  return {
    id: user.id,
    email: user.email ?? null,
    studioName: profile?.studio_name ?? null,
  };
}

export async function getReviewActor(
  project: Pick<ProjectRecord, "id" | "owner_id" | "share_token">
): Promise<ReviewActor | null> {
  const owner = await getAuthenticatedOwner();
  if (owner && owner.id === project.owner_id) {
    return {
      role: "owner",
      name: owner.studioName || owner.email || "Desainer",
      ownerId: owner.id,
    };
  }
  if (owner) {
    const teamRole = await resolveProjectTeamRole(project.owner_id, owner.id, owner.email);
    if (teamRole) {
      return {
        role: "owner",
        name: owner.studioName || owner.email || "Anggota Tim",
        ownerId: owner.id,
        ...(teamRole !== "owner" ? { teamRole } : {}),
      };
    }
  }

  const cookieStore = await cookies();
  const raw = cookieStore.get(guestCookieName(project.id))?.value;
  if (!raw) return null;

  const parsed = await verifyGuestToken(raw);
  if (!parsed) return null;
  if (parsed.projectId !== project.id || parsed.shareToken !== project.share_token) {
    return null;
  }

  return {
    role: "client",
    name: parsed.guestName,
    guestId: parsed.guestId,
  };
}

export async function buildReviewBundle(
  project: ProjectRecord,
  actor: ReviewActor
): Promise<ReviewBundle> {
  const admin = createAdminSupabaseClient();

  const [
    profileRes,
    versionsRes,
    framesRes,
    pinsRes,
    commentsRes,
    actRes,
    coRes,
    votesRes,
    conceptVotesRes,
    payConfigRes,
    invoiceRes,
  ] = await Promise.all([
    admin
      .from("profiles")
      .select("studio_name, brand_logo_path, brand_accent_color, custom_domain, hide_signoff_badge")
      .eq("id", project.owner_id)
      .maybeSingle(),
    admin
      .from("design_versions")
      .select("*")
      .eq("project_id", project.id)
      .order("version_number", { ascending: true }),
    admin
      .from("design_frames")
      .select("*")
      .eq("project_id", project.id)
      .order("sort_order", { ascending: true }),
    admin
      .from("pins")
      .select("*")
      .eq("project_id", project.id)
      .order("pin_number", { ascending: true }),
    admin
      .from("pin_comments")
      .select("*")
      .eq("project_id", project.id)
      .order("created_at", { ascending: true }),
    admin
      .from("project_activity")
      .select("*")
      .eq("project_id", project.id)
      .order("created_at", { ascending: false })
      .limit(50),
    admin
      .from("change_orders")
      .select("*")
      .eq("project_id", project.id)
      .order("created_at", { ascending: false }),
    admin.from("pin_votes").select("pin_id, voter_key").eq("project_id", project.id),
    admin.from("concept_votes").select("frame_id, voter_key").eq("project_id", project.id),
    admin
      .from("owner_payment_configs")
      .select("id, track, provider, label, account_details, is_active")
      .eq("owner_id", project.owner_id)
      .eq("is_active", true),
    admin
      .from("payment_invoices")
      .select("*")
      .eq("project_id", project.id)
      .order("created_at", { ascending: false }),
  ]);

  const rawFrames = (framesRes.data ?? []) as DesignFrameRecord[];
  const rawCommentsAll = (commentsRes.data ?? []) as PinCommentRecord[];
  const thumbPathOf = (f: DesignFrameRecord) => {
    const p = (f.frame_meta as { thumb_path?: unknown } | null)?.thumb_path;
    return typeof p === "string" ? p : null;
  };
  let signedUrlMap = new Map<string, string>();
  const attachmentPaths = rawCommentsAll
    .map((c) => (c.deleted_at ? null : c.attachment_path))
    .filter((p): p is string => Boolean(p));
  const rawPayConfigs = (payConfigRes?.data ?? []) as {
    id: string;
    track: PaymentTrack;
    provider: PaymentProvider;
    label: string;
    account_details: Record<string, unknown> | null;
  }[];
  const rawInvoices = (invoiceRes?.data ?? []) as PaymentInvoiceRecord[];
  const qrisPaths = rawPayConfigs
    .map((c) =>
      typeof c.account_details?.qris_image_path === "string"
        ? c.account_details.qris_image_path
        : null
    )
    .filter((p): p is string => Boolean(p));
  const proofPaths = rawInvoices.map((i) => i.proof_path).filter((p): p is string => Boolean(p));

  const brandLogoPath =
    (profileRes.data as { brand_logo_path?: string | null } | null)?.brand_logo_path ?? null;
  if (
    rawFrames.length > 0 ||
    attachmentPaths.length > 0 ||
    brandLogoPath ||
    qrisPaths.length > 0 ||
    proofPaths.length > 0
  ) {
    const paths = [
      ...rawFrames.map((f) => f.image_path),
      ...rawFrames.map(thumbPathOf).filter((p): p is string => Boolean(p)),
      ...attachmentPaths,
      ...qrisPaths,
      ...proofPaths,
      ...(brandLogoPath ? [brandLogoPath] : []),
    ];
    const { data: signed } = await admin.storage
      .from("design-assets")
      .createSignedUrls(paths, 3600);
    if (signed) {
      signedUrlMap = new Map(
        signed
          .filter((item): item is typeof item & { path: string; signedUrl: string } =>
            Boolean(item.path && item.signedUrl)
          )
          .map((item) => [item.path, item.signedUrl])
      );
    }
  }

  const frames: DesignFrameRecord[] = rawFrames.map((f) => {
    const thumb = thumbPathOf(f);
    return {
      ...f,
      signed_url: signedUrlMap.get(f.image_path),
      thumb_url: thumb ? signedUrlMap.get(thumb) : undefined,
    };
  });

  // Draft isolation & Internal-Only Private Notes isolation
  const isInternalTeam = actor.role === "owner";
  const rawPins = (pinsRes.data ?? []) as Omit<PinRecord, "comments">[];
  const visiblePins = rawPins.filter((p) => {
    if (!isInternalTeam && p.visibility === "internal_team") return false;
    if (p.submitted_at !== null) return true;
    return actor.role === "client" && actor.guestId && p.author_session_id === actor.guestId;
  });

  const visiblePinIds = new Set(visiblePins.map((p) => p.id));
  const commentsByPin = new Map<string, PinCommentRecord[]>();
  for (const c of rawCommentsAll) {
    if (!visiblePinIds.has(c.pin_id)) continue;
    const list = commentsByPin.get(c.pin_id) ?? [];
    list.push({
      ...c,
      ...(c.attachment_path && !c.deleted_at
        ? { attachment_url: signedUrlMap.get(c.attachment_path) }
        : {}),
    });
    commentsByPin.set(c.pin_id, list);
  }

  const actorVoterKey =
    actor.role === "owner"
      ? `owner:${actor.ownerId ?? "owner"}`
      : `guest:${actor.guestId ?? actor.name}`;
  const voteCounts = new Map<string, number>();
  const viewerVotedPins = new Set<string>();
  for (const row of (votesRes.data ?? []) as { pin_id: string; voter_key: string }[]) {
    voteCounts.set(row.pin_id, (voteCounts.get(row.pin_id) ?? 0) + 1);
    if (row.voter_key === actorVoterKey) {
      viewerVotedPins.add(row.pin_id);
    }
  }

  const pins: PinRecord[] = visiblePins.map((p) => ({
    ...p,
    comments: commentsByPin.get(p.id) ?? [],
    vote_count: voteCounts.get(p.id) ?? 0,
    viewer_has_voted: viewerVotedPins.has(p.id),
  }));

  const conceptVoteCounts = new Map<string, number>();
  const viewerVotedConcepts = new Set<string>();
  for (const row of (conceptVotesRes?.data ?? []) as { frame_id: string; voter_key: string }[]) {
    conceptVoteCounts.set(row.frame_id, (conceptVoteCounts.get(row.frame_id) ?? 0) + 1);
    if (row.voter_key === actorVoterKey) {
      viewerVotedConcepts.add(row.frame_id);
    }
  }
  const conceptVotes: ConceptVoteSummary[] = rawFrames
    .filter((f) => conceptVoteCounts.has(f.id) || viewerVotedConcepts.has(f.id))
    .map((f) => ({
      frame_id: f.id,
      count: conceptVoteCounts.get(f.id) ?? 0,
      viewer_voted: viewerVotedConcepts.has(f.id),
    }));

  const changeOrders: ChangeOrderRecord[] = ((coRes.data ?? []) as ChangeOrderRecord[]).map(
    (co) => ({
      ...co,
      amount_idr: Number(co.amount_idr) || 0,
      extra_rounds: Number(co.extra_rounds) || 0,
    })
  );

  const rawActivities = (actRes.data ?? []) as ProjectActivityRecord[];
  const activities = isInternalTeam
    ? rawActivities
    : rawActivities.filter(
        (act) =>
          act.action_type !== "team_member_added" && act.action_type !== "team_member_removed"
      );

  const branding = buildWhiteLabelBranding(
    (profileRes.data as {
      brand_logo_path?: string | null;
      brand_accent_color?: string | null;
      custom_domain?: string | null;
      hide_signoff_badge?: boolean | null;
    } | null) ?? null,
    brandLogoPath ? (signedUrlMap.get(brandLogoPath) ?? null) : null
  );

  const paymentOptions: PublicPaymentOption[] = rawPayConfigs.map((c) => {
    const details = (c.account_details ?? {}) as Record<string, unknown>;
    const qrisPath = typeof details.qris_image_path === "string" ? details.qris_image_path : null;
    return {
      id: c.id,
      track: c.track,
      provider: c.provider,
      label: c.label,
      accountDetails: {
        ...(typeof details.bankName === "string" ? { bankName: details.bankName } : {}),
        ...(typeof details.accountNumber === "string"
          ? { accountNumber: details.accountNumber }
          : {}),
        ...(typeof details.accountHolder === "string"
          ? { accountHolder: details.accountHolder }
          : {}),
        ...(typeof details.instructions === "string" ? { instructions: details.instructions } : {}),
        ...(qrisPath ? { qrisUrl: signedUrlMap.get(qrisPath) ?? null } : {}),
      },
    };
  });

  const paymentInvoices: PaymentInvoiceRecord[] = rawInvoices.map((inv) => ({
    ...inv,
    amount_idr: Number(inv.amount_idr) || 0,
    ...(inv.proof_path ? { proof_url: signedUrlMap.get(inv.proof_path) ?? null } : {}),
  }));

  return {
    project: {
      id: project.id,
      title: project.title,
      client_name: project.client_name,
      share_token: project.share_token,
      has_passcode: Boolean(project.passcode_hash),
      review_due_at: project.review_due_at,
      archived_at: project.archived_at,
      studio_name: profileRes.data?.studio_name ?? null,
      ...(branding ? { branding } : {}),
      contract_config: normalizeContractConfig(project.contract_config),
      final_approver_name: project.final_approver_name ?? null,
      locale: normalizeLocale(project.locale),
    },
    actor,
    versions: (versionsRes.data ?? []) as DesignVersionRecord[],
    frames,
    pins,
    activities,
    changeOrders,
    conceptVotes,
    ...(paymentOptions.length > 0 ? { paymentOptions } : {}),
    ...(paymentInvoices.length > 0 ? { paymentInvoices } : {}),
  };
}
