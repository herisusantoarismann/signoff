import {
  assertCanApproveVersion,
  assertCanCreatePin,
  assertCanProposeChangeOrder,
  assertCanRecordApproval,
  assertCanRespondChangeOrder,
  assertCanSetPinScope,
  assertCanTogglePinVote,
  assertCanVerifyPinFix,
  assertCanVoteConcept,
  buildApprovalStatement,
  buildOwnerRecordedStatement,
} from "@/lib/future/revision-policy";
import {
  applyAcceptedChangeOrderToContract,
  sanitizeChangeOrderInput,
} from "@/lib/future/change-orders";
import type {
  ApprovalSource,
  ChangeOrderRecord,
  DesignFrameRecord,
  DesignVersionRecord,
  PinCommentRecord,
  PinRecord,
  PinScopeStatus,
  PinStatus,
  ProjectRecord,
  ReviewActor,
  ReviewBundle,
} from "@/lib/domain/types";
import type { PendingPinInput } from "@/components/organisms/DesignCanvas";

export const DEMO_STORAGE_KEY = "signoff_demo_state_v1";
export const DEMO_CHANNEL_NAME = "signoff-demo";

const DEMO_PROJECT_ID = "demo-proj-kopikita";
const DEMO_V1_ID = "demo-ver-v1";
const DEMO_V2_ID = "demo-ver-v2";
const DEMO_F1_V1_ID = "demo-frame-v1-hero";
const DEMO_F2_V1_ID = "demo-frame-v1-mobile";
const DEMO_F1_V2_ID = "demo-frame-v2-hero";
const DEMO_F2_V2_ID = "demo-frame-v2-mobile";
const DEMO_CLIENT_SESSION_ID = "demo-guest-budi";
const DEMO_OWNER_ID = "demo-owner-studio-senja";

export function createInitialDemoBundle(role: "client" | "owner" = "client"): ReviewBundle {
  const actor: ReviewActor =
    role === "owner"
      ? { role: "owner", name: "Raka — Studio Senja", ownerId: DEMO_OWNER_ID }
      : { role: "client", name: "Budi — KopiKita", guestId: DEMO_CLIENT_SESSION_ID };

  const versions: DesignVersionRecord[] = [
    {
      id: DEMO_V1_ID,
      project_id: DEMO_PROJECT_ID,
      version_number: 1,
      round_number: 1,
      label: "v1",
      notes: "Draft awal halaman menu & checkout KopiKita.",
      status: "changes_requested",
      approved_by_name: null,
      approved_at: null,
      approval_statement: null,
      approval_method: null,
      approval_source: null,
      approval_note: null,
      created_at: "2026-11-24T09:00:00.000Z",
    },
    {
      id: DEMO_V2_ID,
      project_id: DEMO_PROJECT_ID,
      version_number: 2,
      round_number: 2,
      label: "v2",
      notes:
        "• Kontras tombol CTA utama diperkuat\n• Menambahkan badge promo 20% dan QRIS instan di checkout",
      status: "in_review",
      approved_by_name: null,
      approved_at: null,
      approval_statement: null,
      approval_method: null,
      approval_source: null,
      approval_note: null,
      created_at: "2026-11-26T10:30:00.000Z",
    },
  ];

  const frames: DesignFrameRecord[] = [
    {
      id: DEMO_F1_V1_ID,
      project_id: DEMO_PROJECT_ID,
      version_id: DEMO_V1_ID,
      title: "01. Hero & Menu Desktop",
      media_type: "image",
      image_path: "/demo/kopikita-v1-hero.svg",
      signed_url: "/demo/kopikita-v1-hero.svg",
      sort_order: 0,
      width_px: 1280,
      height_px: 800,
      frame_meta: null,
    },
    {
      id: DEMO_F2_V1_ID,
      project_id: DEMO_PROJECT_ID,
      version_id: DEMO_V1_ID,
      title: "02. Checkout Mobile",
      media_type: "image",
      image_path: "/demo/kopikita-v1-mobile.svg",
      signed_url: "/demo/kopikita-v1-mobile.svg",
      sort_order: 1,
      width_px: 390,
      height_px: 844,
      frame_meta: null,
    },
    {
      id: DEMO_F1_V2_ID,
      project_id: DEMO_PROJECT_ID,
      version_id: DEMO_V2_ID,
      title: "01. Hero & Menu Desktop",
      media_type: "image",
      image_path: "/demo/kopikita-v2-hero.svg",
      signed_url: "/demo/kopikita-v2-hero.svg",
      sort_order: 0,
      width_px: 1280,
      height_px: 800,
      frame_meta: null,
    },
    {
      id: DEMO_F2_V2_ID,
      project_id: DEMO_PROJECT_ID,
      version_id: DEMO_V2_ID,
      title: "02. Checkout Mobile",
      media_type: "image",
      image_path: "/demo/kopikita-v2-mobile.svg",
      signed_url: "/demo/kopikita-v2-mobile.svg",
      sort_order: 1,
      width_px: 390,
      height_px: 844,
      frame_meta: null,
    },
  ];

  const pins: PinRecord[] = [
    {
      id: "demo-pin-1",
      project_id: DEMO_PROJECT_ID,
      frame_id: DEMO_F1_V1_ID,
      pin_number: 1,
      kind: "box",
      x_norm: 0.09,
      y_norm: 0.44,
      w_norm: 0.14,
      h_norm: 0.08,
      category: "visual",
      status: "resolved",
      scope_status: "in_scope",
      visibility: "public",
      client_meta: { viewport: "Desktop 1440×900" },
      author_name: "Budi — KopiKita",
      author_role: "client",
      author_session_id: DEMO_CLIENT_SESSION_ID,
      submitted_at: "2026-11-24T11:10:00.000Z",
      created_at: "2026-11-24T11:00:00.000Z",
      comments: [
        {
          id: "demo-c-1",
          project_id: DEMO_PROJECT_ID,
          pin_id: "demo-pin-1",
          author_name: "Budi — KopiKita",
          author_role: "client",
          author_session_id: DEMO_CLIENT_SESSION_ID,
          body: "Tombol CTA di v1 warnanya agak menyatu dengan background, kurang mencolok.",
          edited_at: null,
          deleted_at: null,
          created_at: "2026-11-24T11:00:00.000Z",
        },
        {
          id: "demo-c-2",
          project_id: DEMO_PROJECT_ID,
          pin_id: "demo-pin-1",
          author_name: "Raka — Studio Senja",
          author_role: "owner",
          author_session_id: DEMO_OWNER_ID,
          body: "Siap Mas Budi, di v2 sudah pakai kontras gelap-emas yang lebih tegas.",
          edited_at: null,
          deleted_at: null,
          created_at: "2026-11-24T14:20:00.000Z",
        },
      ],
    },
    {
      id: "demo-pin-2",
      project_id: DEMO_PROJECT_ID,
      frame_id: DEMO_F1_V2_ID,
      pin_number: 2,
      kind: "box",
      x_norm: 0.08,
      y_norm: 0.25,
      w_norm: 0.34,
      h_norm: 0.14,
      category: "copy",
      status: "open",
      scope_status: "in_scope",
      visibility: "public",
      client_meta: { viewport: "Desktop 1440×900" },
      author_name: "Budi — KopiKita",
      author_role: "client",
      author_session_id: DEMO_CLIENT_SESSION_ID,
      submitted_at: "2026-11-26T11:00:00.000Z",
      created_at: "2026-11-26T11:00:00.000Z",
      comments: [
        {
          id: "demo-c-3",
          project_id: DEMO_PROJECT_ID,
          pin_id: "demo-pin-2",
          author_name: "Budi — KopiKita",
          author_role: "client",
          author_session_id: DEMO_CLIENT_SESSION_ID,
          body: "Boleh cek ulang janji 'Antar 25 Menit' — kurir kita biasanya 30 menit.",
          edited_at: null,
          deleted_at: null,
          created_at: "2026-11-26T11:00:00.000Z",
        },
      ],
    },
    {
      id: "demo-pin-3",
      project_id: DEMO_PROJECT_ID,
      frame_id: DEMO_F1_V2_ID,
      pin_number: 3,
      kind: "point",
      x_norm: 0.89,
      y_norm: 0.87,
      w_norm: null,
      h_norm: null,
      category: "layout",
      status: "resolved",
      scope_status: "in_scope",
      visibility: "public",
      client_meta: { viewport: "Desktop 1440×900" },
      author_name: "Raka — Studio Senja",
      author_role: "owner",
      author_session_id: DEMO_OWNER_ID,
      submitted_at: "2026-11-26T12:00:00.000Z",
      created_at: "2026-11-26T12:00:00.000Z",
      comments: [
        {
          id: "demo-c-4",
          project_id: DEMO_PROJECT_ID,
          pin_id: "demo-pin-3",
          author_name: "Raka — Studio Senja",
          author_role: "owner",
          author_session_id: DEMO_OWNER_ID,
          body: "Tombol + Tambah di kartu menu sudah diratakan dengan harga.",
          edited_at: null,
          deleted_at: null,
          created_at: "2026-11-26T12:00:00.000Z",
        },
      ],
    },
  ];

  return {
    project: {
      id: DEMO_PROJECT_ID,
      title: "Landing Page KopiKita (Demo)",
      client_name: "KopiKita Roastery",
      share_token: "demo-kopikita",
      has_passcode: false,
      review_due_at: "2026-12-15T17:00:00.000Z",
      archived_at: null,
      studio_name: "Studio Senja",
      contract_config: null,
      final_approver_name: null,
      locale: "id",
    },
    actor,
    versions,
    frames,
    pins,
    activities: [
      {
        id: "demo-act-1",
        project_id: DEMO_PROJECT_ID,
        actor_name: "Raka — Studio Senja",
        action_type: "version_uploaded",
        metadata: { label: "v2" },
        created_at: "2026-11-26T10:30:00.000Z",
      },
    ],
    changeOrders: [],
  };
}

let inMemoryFallbackBundle: ReviewBundle | null = null;

/**
 * Versions uploaded inside the demo keep their images as blob: URLs (nothing leaves the
 * browser). Those URLs die with the page, so on reload such versions are removed again.
 */
function dropDeadDemoUploads(bundle: ReviewBundle): ReviewBundle {
  const deadFrames = new Set(
    bundle.frames.filter((f) => f.image_path.startsWith("blob:")).map((f) => f.id)
  );
  if (deadFrames.size === 0) return bundle;
  const deadVersions = new Set(
    bundle.frames.filter((f) => deadFrames.has(f.id)).map((f) => f.version_id)
  );
  return {
    ...bundle,
    versions: bundle.versions.filter((v) => !deadVersions.has(v.id)),
    frames: bundle.frames.filter((f) => !deadVersions.has(f.version_id)),
    pins: bundle.pins.filter((p) => !deadFrames.has(p.frame_id)),
  };
}

function stripActor(bundle: ReviewBundle): Omit<ReviewBundle, "actor"> {
  const { actor: _actor, ...rest } = bundle;
  void _actor;
  return rest;
}

export function loadDemoBundle(role: "client" | "owner"): ReviewBundle {
  const fresh = createInitialDemoBundle(role);
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      const raw = window.localStorage.getItem(DEMO_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<Omit<ReviewBundle, "actor">> | null;
        if (
          parsed &&
          typeof parsed === "object" &&
          parsed.project &&
          Array.isArray(parsed.versions) &&
          Array.isArray(parsed.frames) &&
          Array.isArray(parsed.pins)
        ) {
          return dropDeadDemoUploads({
            ...(parsed as Omit<ReviewBundle, "actor">),
            activities: Array.isArray(parsed.activities) ? parsed.activities : fresh.activities,
            changeOrders: Array.isArray(parsed.changeOrders) ? parsed.changeOrders : [],
            actor: fresh.actor,
          });
        }
      }
    }
  } catch {
    if (inMemoryFallbackBundle) {
      return { ...inMemoryFallbackBundle, actor: fresh.actor };
    }
  }
  return fresh;
}

export function saveAndBroadcastDemoBundle(bundle: ReviewBundle) {
  const shared = stripActor(bundle);
  inMemoryFallbackBundle = bundle;
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(shared));
    }
  } catch {
    // Graceful fallback in private mode
  }
  try {
    if (typeof BroadcastChannel !== "undefined") {
      const ch = new BroadcastChannel(DEMO_CHANNEL_NAME);
      ch.postMessage({ type: "demo_sync", payload: shared });
      ch.close();
    }
  } catch {
    // Graceful fallback when BroadcastChannel is unsupported
  }
}

export function resetDemoBundle(role: "client" | "owner"): ReviewBundle {
  const fresh = createInitialDemoBundle(role);
  inMemoryFallbackBundle = fresh;
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.removeItem(DEMO_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
  try {
    if (typeof BroadcastChannel !== "undefined") {
      const ch = new BroadcastChannel(DEMO_CHANNEL_NAME);
      ch.postMessage({ type: "demo_sync", payload: stripActor(fresh) });
      ch.close();
    }
  } catch {
    // Ignore BroadcastChannel errors
  }
  return fresh;
}

function getDemoPolicyProject(bundle: ReviewBundle): ProjectRecord {
  return {
    id: bundle.project.id,
    owner_id: DEMO_OWNER_ID,
    title: bundle.project.title,
    client_name: bundle.project.client_name,
    share_token: bundle.project.share_token,
    passcode_hash: null,
    contract_config: bundle.project.contract_config ?? null,
    final_approver_name: bundle.project.final_approver_name ?? null,
    locale: bundle.project.locale ?? "id",
    review_due_at: bundle.project.review_due_at,
    owner_last_viewed_at: null,
    archived_at: bundle.project.archived_at,
    created_at: "2026-11-24T09:00:00.000Z",
  };
}

export function demoCreatePin(
  bundle: ReviewBundle,
  frameId: string,
  input: PendingPinInput
): { bundle: ReviewBundle; created: PinRecord } {
  const frame = bundle.frames.find((f) => f.id === frameId);
  if (!frame) throw new Error("Frame tidak ditemukan.");
  const version = bundle.versions.find((v) => v.id === frame.version_id);
  if (!version) throw new Error("Versi tidak ditemukan.");

  assertCanCreatePin({
    project: getDemoPolicyProject(bundle),
    version,
    actorRole: bundle.actor.role,
  });

  const nextNum = bundle.pins.reduce((max, p) => Math.max(max, p.pin_number), 0) + 1;
  const now = new Date().toISOString();
  const pinId = `demo-pin-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`;
  const sessionId = bundle.actor.guestId ?? bundle.actor.ownerId ?? "demo-actor";

  const comment: PinCommentRecord = {
    id: `demo-c-${Date.now()}`,
    project_id: bundle.project.id,
    pin_id: pinId,
    author_name: bundle.actor.name,
    author_role: bundle.actor.role,
    author_session_id: sessionId,
    body: input.body,
    edited_at: null,
    deleted_at: null,
    created_at: now,
  };

  const created: PinRecord = {
    id: pinId,
    project_id: bundle.project.id,
    frame_id: frameId,
    pin_number: nextNum,
    kind: input.kind,
    x_norm: input.xNorm,
    y_norm: input.yNorm,
    w_norm: input.wNorm ?? null,
    h_norm: input.hNorm ?? null,
    timestamp_ms: typeof input.timestampMs === "number" ? input.timestampMs : null,
    category: input.category,
    status: "open",
    scope_status: "in_scope",
    visibility:
      bundle.actor.role === "owner" && input.visibility === "internal_team"
        ? "internal_team"
        : "public",
    client_meta: input.clientMeta,
    author_name: bundle.actor.name,
    author_role: bundle.actor.role,
    author_session_id: sessionId,
    submitted_at: bundle.actor.role === "owner" ? now : null,
    created_at: now,
    comments: [comment],
  };

  const nextBundle: ReviewBundle = {
    ...bundle,
    pins: [...bundle.pins, created],
  };
  saveAndBroadcastDemoBundle(nextBundle);
  return { bundle: nextBundle, created };
}

export function demoSubmitDrafts(bundle: ReviewBundle): {
  bundle: ReviewBundle;
  submittedCount: number;
} {
  const drafts = bundle.pins.filter((p) => p.submitted_at === null);
  if (drafts.length === 0) return { bundle, submittedCount: 0 };

  const policyProject = getDemoPolicyProject(bundle);
  for (const d of drafts) {
    const f = bundle.frames.find((x) => x.id === d.frame_id);
    const v = f ? bundle.versions.find((y) => y.id === f.version_id) : null;
    if (v) {
      assertCanCreatePin({ project: policyProject, version: v, actorRole: "client" });
    }
  }

  const now = new Date().toISOString();
  const nextBundle: ReviewBundle = {
    ...bundle,
    pins: bundle.pins.map((p) => (p.submitted_at === null ? { ...p, submitted_at: now } : p)),
  };
  saveAndBroadcastDemoBundle(nextBundle);
  return { bundle: nextBundle, submittedCount: drafts.length };
}

export function demoChangePinStatus(
  bundle: ReviewBundle,
  pinId: string,
  status: PinStatus
): ReviewBundle {
  const nextBundle: ReviewBundle = {
    ...bundle,
    pins: bundle.pins.map((p) => (p.id === pinId ? { ...p, status } : p)),
  };
  saveAndBroadcastDemoBundle(nextBundle);
  return nextBundle;
}

export function demoDeletePin(bundle: ReviewBundle, pinId: string): ReviewBundle {
  const nextBundle: ReviewBundle = {
    ...bundle,
    pins: bundle.pins.filter((p) => p.id !== pinId),
  };
  saveAndBroadcastDemoBundle(nextBundle);
  return nextBundle;
}

export function demoAddReply(
  bundle: ReviewBundle,
  pinId: string,
  body: string,
  audio?: { blob: Blob; durationSec: number; previewUrl: string }
): ReviewBundle {
  const now = new Date().toISOString();
  const sessionId = bundle.actor.guestId ?? bundle.actor.ownerId ?? "demo-actor";
  const audioUrl =
    audio && typeof URL !== "undefined" && typeof URL.createObjectURL === "function"
      ? URL.createObjectURL(audio.blob)
      : audio?.previewUrl;
  const fallbackBody = audio
    ? `Voice note (${Math.floor(audio.durationSec / 60)}:${String(audio.durationSec % 60).padStart(2, "0")})`
    : "";
  const reply: PinCommentRecord = {
    id: `demo-c-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
    project_id: bundle.project.id,
    pin_id: pinId,
    author_name: bundle.actor.name,
    author_role: bundle.actor.role,
    author_session_id: sessionId,
    body: body.trim() || fallbackBody,
    attachment_path: audioUrl ?? null,
    attachment_kind: audioUrl ? "audio" : null,
    attachment_url: audioUrl,
    edited_at: null,
    deleted_at: null,
    created_at: now,
  };
  const nextBundle: ReviewBundle = {
    ...bundle,
    pins: bundle.pins.map((p) => (p.id === pinId ? { ...p, comments: [...p.comments, reply] } : p)),
  };
  saveAndBroadcastDemoBundle(nextBundle);
  return nextBundle;
}

export function demoEditComment(
  bundle: ReviewBundle,
  commentId: string,
  body: string
): ReviewBundle {
  const now = new Date().toISOString();
  const nextBundle: ReviewBundle = {
    ...bundle,
    pins: bundle.pins.map((p) => ({
      ...p,
      comments: p.comments.map((c) => (c.id === commentId ? { ...c, body, edited_at: now } : c)),
    })),
  };
  saveAndBroadcastDemoBundle(nextBundle);
  return nextBundle;
}

export function demoDeleteComment(bundle: ReviewBundle, commentId: string): ReviewBundle {
  const nextBundle: ReviewBundle = {
    ...bundle,
    pins: bundle.pins.map((p) => ({
      ...p,
      comments: p.comments.filter((c) => c.id !== commentId),
    })),
  };
  saveAndBroadcastDemoBundle(nextBundle);
  return nextBundle;
}

export function demoApproveVersion(
  bundle: ReviewBundle,
  versionId: string,
  confirmName: string
): ReviewBundle {
  const sorted = [...bundle.versions].sort((a, b) => a.version_number - b.version_number);
  const latestVersion = sorted[sorted.length - 1];
  const targetVersion = sorted.find((v) => v.id === versionId);
  if (!latestVersion || !targetVersion) {
    throw new Error("Versi tidak ditemukan.");
  }

  const cleanName = confirmName.trim() || bundle.actor.name;
  assertCanApproveVersion({
    project: getDemoPolicyProject(bundle),
    latestVersion,
    targetVersion,
    actorRole: "client",
    actorName: bundle.actor.name,
    confirmName: cleanName,
    agreed: true,
  });

  const now = new Date().toISOString();
  const nextBundle: ReviewBundle = {
    ...bundle,
    versions: bundle.versions.map((v) =>
      v.id === versionId
        ? {
            ...v,
            status: "approved",
            // Same as the server: the recorded name is the session's name, not the typed one.
            approved_by_name: bundle.actor.name,
            approved_at: now,
            approval_statement: buildApprovalStatement({
              versionLabel: targetVersion.label,
              actorName: bundle.actor.name,
            }),
            approval_method: "client_link",
            approval_source: null,
            approval_note: null,
          }
        : v
    ),
  };
  saveAndBroadcastDemoBundle(nextBundle);
  return nextBundle;
}

// ---------- Owner actions in the demo (the "Sebagai Desainer" view) ----------

function latestOf(bundle: ReviewBundle): DesignVersionRecord {
  return [...bundle.versions].sort((a, b) => b.version_number - a.version_number)[0];
}

/** Owner records an approval the client gave elsewhere (same rules as the real API). */
export function demoRecordApproval(
  bundle: ReviewBundle,
  versionId: string,
  data: { clientName: string; source: ApprovalSource; note: string }
): ReviewBundle {
  const latestVersion = latestOf(bundle);
  const targetVersion = bundle.versions.find((v) => v.id === versionId);
  if (!latestVersion || !targetVersion) throw new Error("Versi tidak ditemukan.");
  const clientName = data.clientName.trim().slice(0, 60);
  assertCanRecordApproval({
    project: getDemoPolicyProject(bundle),
    latestVersion,
    targetVersion,
    actorRole: "owner",
    clientName,
    source: data.source,
  });
  const next: ReviewBundle = {
    ...bundle,
    versions: bundle.versions.map((v) =>
      v.id === versionId
        ? {
            ...v,
            status: "approved",
            approved_by_name: clientName,
            approved_at: new Date().toISOString(),
            approval_statement: buildOwnerRecordedStatement({
              ownerName: bundle.actor.name,
              clientName,
              source: data.source,
            }),
            approval_method: "owner_recorded",
            approval_source: data.source,
            approval_note: data.note.trim().slice(0, 240) || null,
          }
        : v
    ),
  };
  saveAndBroadcastDemoBundle(next);
  return next;
}

/** Owner flips the latest version between "in_review" and "changes_requested". */
export function demoSwitchVersionStatus(
  bundle: ReviewBundle,
  versionId: string,
  nextStatus: "in_review" | "changes_requested"
): ReviewBundle {
  const target = bundle.versions.find((v) => v.id === versionId);
  if (!target || target.status === "approved")
    throw new Error("Versi yang sudah di-ACC tidak bisa diubah.");
  const next = {
    ...bundle,
    versions: bundle.versions.map((v) => (v.id === versionId ? { ...v, status: nextStatus } : v)),
  };
  saveAndBroadcastDemoBundle(next);
  return next;
}

export function demoRenameFrame(
  bundle: ReviewBundle,
  frameId: string,
  title: string
): ReviewBundle {
  const clean = title.trim().slice(0, 120);
  if (!clean) return bundle;
  const next = {
    ...bundle,
    frames: bundle.frames.map((f) => (f.id === frameId ? { ...f, title: clean } : f)),
  };
  saveAndBroadcastDemoBundle(next);
  return next;
}

export function demoReorderFrames(bundle: ReviewBundle, orderedFrameIds: string[]): ReviewBundle {
  const order = new Map(orderedFrameIds.map((id, i) => [id, i]));
  const next = {
    ...bundle,
    frames: bundle.frames.map((f) =>
      order.has(f.id) ? { ...f, sort_order: order.get(f.id)! } : f
    ),
  };
  saveAndBroadcastDemoBundle(next);
  return next;
}

/**
 * Owner uploads a new version in the demo. Images stay in this browser (object URLs), so the
 * version disappears on reload (see dropDeadDemoUploads); nothing is sent anywhere.
 */
export function demoUploadVersion(
  bundle: ReviewBundle,
  input: {
    notes: string;
    versionMode?: DesignVersionRecord["version_mode"];
    frames: {
      file: File;
      title: string;
      width: number;
      height: number;
      mediaType?: DesignFrameRecord["media_type"];
      frameMeta?: Record<string, unknown> | null;
    }[];
  }
): ReviewBundle {
  if (input.frames.length === 0) throw new Error("Pilih minimal 1 gambar.");
  const latest = latestOf(bundle);
  const versionNumber = (latest?.version_number ?? 0) + 1;
  const versionId = `demo-upload-${Date.now().toString(36)}`;
  const now = new Date().toISOString();
  const version: DesignVersionRecord = {
    id: versionId,
    project_id: bundle.project.id,
    version_number: versionNumber,
    round_number: versionNumber - 1,
    label: `v${versionNumber}`,
    notes: input.notes,
    status: "in_review",
    approved_by_name: null,
    approved_at: null,
    approval_statement: null,
    approval_method: null,
    approval_source: null,
    approval_note: null,
    version_mode: input.versionMode ?? "standard",
    created_at: now,
  };
  const frames: DesignFrameRecord[] = input.frames.map((fr, i) => {
    const url = URL.createObjectURL(fr.file);
    return {
      id: `${versionId}-f${i + 1}`,
      version_id: versionId,
      project_id: bundle.project.id,
      title: fr.title.trim().slice(0, 120) || `Frame ${i + 1}`,
      media_type: fr.mediaType ?? "image",
      image_path: url,
      signed_url: url,
      width_px: fr.width,
      height_px: fr.height,
      frame_meta: fr.frameMeta ?? null,
      sort_order: i,
    };
  });
  const next = {
    ...bundle,
    versions: [...bundle.versions, version],
    frames: [...bundle.frames, ...frames],
  };
  saveAndBroadcastDemoBundle(next);
  return next;
}

export function demoChangePinScope(
  bundle: ReviewBundle,
  pinId: string,
  scopeStatus: PinScopeStatus
): ReviewBundle {
  const pin = bundle.pins.find((p) => p.id === pinId);
  if (!pin) throw new Error("Pin tidak ditemukan.");
  const frame = bundle.frames.find((f) => f.id === pin.frame_id);
  const version = bundle.versions.find((v) => v.id === frame?.version_id);
  if (!version) throw new Error("Versi tidak ditemukan.");

  assertCanSetPinScope({
    project: getDemoPolicyProject(bundle),
    version,
    pin,
    actorRole: bundle.actor.role,
  });

  const next: ReviewBundle = {
    ...bundle,
    pins: bundle.pins.map((p) => (p.id === pinId ? { ...p, scope_status: scopeStatus } : p)),
    activities: [
      {
        id: `demo-act-${Date.now()}`,
        project_id: bundle.project.id,
        actor_name: bundle.actor.name,
        action_type: "pin_scope_changed",
        metadata: { pinNumber: pin.pin_number, scopeStatus },
        created_at: new Date().toISOString(),
      },
      ...bundle.activities,
    ],
  };
  saveAndBroadcastDemoBundle(next);
  return next;
}

export function demoProposeChangeOrder(bundle: ReviewBundle, rawInput: unknown): ReviewBundle {
  assertCanProposeChangeOrder({
    project: getDemoPolicyProject(bundle),
    actorRole: bundle.actor.role,
  });
  const input = sanitizeChangeOrderInput(rawInput);
  const now = new Date().toISOString();

  let pins = bundle.pins;
  let targetPinNumber: number | undefined;
  if (input.kind === "out_of_scope_pin" && input.pinId) {
    const targetPin = bundle.pins.find((p) => p.id === input.pinId);
    if (!targetPin) throw new Error("Pin tidak ditemukan.");
    targetPinNumber = targetPin.pin_number;
    pins = bundle.pins.map((p) =>
      p.id === input.pinId ? { ...p, scope_status: "out_of_scope" } : p
    );
  }

  const created: ChangeOrderRecord = {
    id: `demo-co-${Date.now()}`,
    project_id: bundle.project.id,
    pin_id: input.pinId,
    kind: input.kind,
    title: input.title,
    amount_idr: input.amountIdr,
    extra_rounds: input.extraRounds,
    status: "proposed",
    proposed_by_name: bundle.actor.name,
    accepted_by_name: null,
    accepted_at: null,
    declined_at: null,
    created_at: now,
  };

  const next: ReviewBundle = {
    ...bundle,
    pins,
    changeOrders: [created, ...(bundle.changeOrders ?? [])],
    activities: [
      {
        id: `demo-act-${Date.now()}-co`,
        project_id: bundle.project.id,
        actor_name: bundle.actor.name,
        action_type: "change_order_proposed",
        metadata: {
          changeOrderId: created.id,
          kind: created.kind,
          title: created.title,
          amountIdr: created.amount_idr,
          extraRounds: created.extra_rounds,
          ...(targetPinNumber !== undefined ? { pinNumber: targetPinNumber } : {}),
        },
        created_at: now,
      },
      ...bundle.activities,
    ],
  };
  saveAndBroadcastDemoBundle(next);
  return next;
}

export function demoRespondChangeOrder(
  bundle: ReviewBundle,
  changeOrderId: string,
  decision: "accepted" | "declined"
): ReviewBundle {
  const existing = (bundle.changeOrders ?? []).find((c) => c.id === changeOrderId);
  if (!existing) throw new Error("Change order tidak ditemukan.");

  assertCanRespondChangeOrder({
    project: getDemoPolicyProject(bundle),
    order: existing,
    actorRole: bundle.actor.role,
  });

  const now = new Date().toISOString();
  const updated: ChangeOrderRecord = {
    ...existing,
    status: decision,
    accepted_by_name: bundle.actor.name,
    accepted_at: decision === "accepted" ? now : existing.accepted_at,
    declined_at: decision === "declined" ? now : existing.declined_at,
  };

  const latest = latestOf(bundle);
  const nextContract =
    decision === "accepted"
      ? applyAcceptedChangeOrderToContract(
          bundle.project.contract_config,
          updated,
          Math.max(0, latest?.round_number ?? 0)
        )
      : bundle.project.contract_config;

  const next: ReviewBundle = {
    ...bundle,
    project: {
      ...bundle.project,
      contract_config: nextContract,
    },
    changeOrders: (bundle.changeOrders ?? []).map((c) => (c.id === changeOrderId ? updated : c)),
    activities: [
      {
        id: `demo-act-${Date.now()}-co-resp`,
        project_id: bundle.project.id,
        actor_name: bundle.actor.name,
        action_type: decision === "accepted" ? "change_order_accepted" : "change_order_declined",
        metadata: {
          changeOrderId: updated.id,
          kind: updated.kind,
          title: updated.title,
          amountIdr: updated.amount_idr,
          extraRounds: updated.extra_rounds,
        },
        created_at: now,
      },
      ...bundle.activities,
    ],
  };
  saveAndBroadcastDemoBundle(next);
  return next;
}

export function demoTogglePinVote(bundle: ReviewBundle, pinId: string): ReviewBundle {
  const pin = bundle.pins.find((p) => p.id === pinId);
  if (!pin) throw new Error("Pin tidak ditemukan.");
  const frame = bundle.frames.find((f) => f.id === pin.frame_id);
  const version = bundle.versions.find((v) => v.id === frame?.version_id);
  if (!version) throw new Error("Versi tidak ditemukan.");

  assertCanTogglePinVote({
    project: getDemoPolicyProject(bundle),
    version,
    pin,
  });

  const nextVoted = !pin.viewer_has_voted;
  const baseCount = pin.vote_count ?? 0;
  const nextCount = nextVoted ? baseCount + 1 : Math.max(0, baseCount - 1);

  const next: ReviewBundle = {
    ...bundle,
    pins: bundle.pins.map((p) =>
      p.id === pinId ? { ...p, vote_count: nextCount, viewer_has_voted: nextVoted } : p
    ),
  };
  saveAndBroadcastDemoBundle(next);
  return next;
}

export function demoVerifyPinFix(
  bundle: ReviewBundle,
  pinId: string,
  decision: "confirmed" | "rejected",
  comment?: string
): ReviewBundle {
  const pin = bundle.pins.find((p) => p.id === pinId);
  if (!pin) throw new Error("Pin tidak ditemukan.");

  assertCanVerifyPinFix({
    project: getDemoPolicyProject(bundle),
    pin,
    actorRole: bundle.actor.role,
  });

  const now = new Date().toISOString();
  const cleanComment = decision === "rejected" && comment?.trim() ? comment.trim() : null;
  const nextPin: PinRecord =
    decision === "confirmed"
      ? { ...pin, client_verified_at: now, client_verified_by_name: bundle.actor.name }
      : {
          ...pin,
          status: "open",
          client_verified_at: null,
          client_verified_by_name: null,
          comments: cleanComment
            ? [
                ...pin.comments,
                {
                  id: `demo-c-${Date.now()}`,
                  project_id: bundle.project.id,
                  pin_id: pin.id,
                  author_name: bundle.actor.name,
                  author_role: "client",
                  author_session_id: bundle.actor.guestId ?? null,
                  body: cleanComment,
                  edited_at: null,
                  deleted_at: null,
                  created_at: now,
                },
              ]
            : pin.comments,
        };

  const next: ReviewBundle = {
    ...bundle,
    pins: bundle.pins.map((p) => (p.id === pinId ? nextPin : p)),
    activities: [
      {
        id: `demo-act-${Date.now()}-fix`,
        project_id: bundle.project.id,
        actor_name: bundle.actor.name,
        action_type: decision === "confirmed" ? "fix_confirmed" : "fix_rejected",
        metadata: { pinNumber: pin.pin_number },
        created_at: now,
      },
      ...bundle.activities,
    ],
  };
  saveAndBroadcastDemoBundle(next);
  return next;
}

export function demoVoteConcept(
  bundle: ReviewBundle,
  versionId: string,
  frameId: string
): ReviewBundle {
  const version = bundle.versions.find((v) => v.id === versionId);
  if (!version) throw new Error("Versi tidak ditemukan.");
  const frame = bundle.frames.find((f) => f.id === frameId && f.version_id === versionId);
  if (!frame) throw new Error("Frame tidak ditemukan.");

  assertCanVoteConcept({ project: getDemoPolicyProject(bundle), version });

  const currentList = bundle.conceptVotes ?? [];
  const versionFrameIds = new Set(
    bundle.frames.filter((f) => f.version_id === versionId).map((f) => f.id)
  );
  const existingVoted = currentList.find(
    (cv) => versionFrameIds.has(cv.frame_id) && cv.viewer_voted
  );

  const countMap = new Map<string, number>();
  for (const cv of currentList) {
    countMap.set(cv.frame_id, cv.count);
  }
  if (existingVoted) {
    countMap.set(
      existingVoted.frame_id,
      Math.max(0, (countMap.get(existingVoted.frame_id) ?? 1) - 1)
    );
  }
  const toggledOff = existingVoted?.frame_id === frameId;
  if (!toggledOff) {
    countMap.set(frameId, (countMap.get(frameId) ?? 0) + 1);
  }

  const nextVotes = Array.from(countMap.entries())
    .filter(([, cnt]) => cnt > 0)
    .map(([fId, count]) => ({
      frame_id: fId,
      count,
      viewer_voted: !toggledOff && fId === frameId,
    }));

  const next: ReviewBundle = {
    ...bundle,
    conceptVotes: nextVotes,
  };
  saveAndBroadcastDemoBundle(next);
  return next;
}

export function demoSelectConceptWinner(
  bundle: ReviewBundle,
  versionId: string,
  frameId: string
): ReviewBundle {
  if (bundle.actor.role !== "owner") {
    throw new Error("Hanya pemilik proyek yang dapat memilih pemenang.");
  }
  const version = bundle.versions.find((v) => v.id === versionId);
  if (!version) throw new Error("Versi tidak ditemukan.");
  if (version.status === "approved") throw new Error("Versi sudah di-ACC.");

  const next: ReviewBundle = {
    ...bundle,
    versions: bundle.versions.map((v) =>
      v.id === versionId ? { ...v, winning_frame_id: frameId } : v
    ),
  };
  saveAndBroadcastDemoBundle(next);
  return next;
}
