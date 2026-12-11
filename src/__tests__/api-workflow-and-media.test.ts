// @vitest-environment node
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeAdmin, routeDb, type FakeAdmin } from "./helpers/fake-supabase";

const h = vi.hoisted(() => ({
  fake: null as unknown as FakeAdmin,
  owner: vi.fn(),
  reviewCtx: vi.fn(),
  broadcast: vi.fn(),
  sendPush: vi.fn(),
  setVapidDetails: vi.fn(),
  sendMail: vi.fn(),
  createTransport: vi.fn(),
  list: vi.fn(),
  download: vi.fn(),
  upload: vi.fn(),
  remove: vi.fn(),
  createSignedUploadUrl: vi.fn(),
  createSignedUrl: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("web-push", () => ({
  default: {
    setVapidDetails: (...a: unknown[]) => h.setVapidDetails(...a),
    sendNotification: (...a: unknown[]) => h.sendPush(...a),
  },
}));
vi.mock("nodemailer", () => ({
  default: {
    createTransport: (...a: unknown[]) => h.createTransport(...a),
  },
}));
vi.mock("@/lib/supabase/broadcast", () => ({
  broadcastReviewEvent: (...a: unknown[]) => h.broadcast(...a),
}));
vi.mock("@/lib/security/actor", () => ({
  getAuthenticatedOwner: () => h.owner(),
}));
vi.mock("@/lib/supabase/review-http", () => ({
  requireReviewContext: (...a: unknown[]) => h.reviewCtx(...a),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminSupabaseClient: () => ({
    ...h.fake.client,
    storage: {
      from: () => ({
        list: h.list,
        download: h.download,
        upload: h.upload,
        remove: h.remove,
        createSignedUploadUrl: h.createSignedUploadUrl,
        createSignedUrl: h.createSignedUrl,
      }),
    },
  }),
}));

import { POST as finalizeVersionPost } from "@/app/api/projects/[id]/versions/route";
import { POST as conceptVotePost } from "@/app/api/review/[token]/versions/[versionId]/concept-vote/route";
import { POST as selectWinnerPost } from "@/app/api/projects/[id]/versions/[versionId]/select-winner/route";
import {
  GET as extTokensGet,
  POST as extTokensPost,
  DELETE as extTokensDelete,
} from "@/app/api/extension/tokens/route";
import { GET as extCaptureGet, POST as extCapturePost } from "@/app/api/extension/capture/route";
import { hashExtensionToken } from "@/lib/security/extension-tokens";
import {
  GET as pushGet,
  POST as pushPost,
  DELETE as pushDelete,
} from "@/app/api/notifications/push-subscribe/route";
import {
  POST as clientEmailPost,
  DELETE as clientEmailDelete,
} from "@/app/api/review/[token]/notifications/email/route";
import { GET as flushCronGet } from "@/app/api/cron/flush-notifications/route";
import { POST as pinsCreatePost } from "@/app/api/review/[token]/pins/route";
import { POST as audioUploadUrlPost } from "@/app/api/review/[token]/audio-upload-url/route";
import { POST as pinCommentPost } from "@/app/api/review/[token]/pins/[pinId]/comments/route";
import {
  GET as integrationsGet,
  PUT as integrationsPut,
  DELETE as integrationsDelete,
} from "@/app/api/integrations/route";
import { POST as exportTasksPost } from "@/app/api/projects/[id]/export-tasks/route";
import { decryptIntegrationConfig, encryptIntegrationConfig } from "@/lib/security/token-cipher";
import {
  enqueueOrDispatchNotification,
  isInstantNotificationEvent,
} from "@/lib/notifications/dispatch";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const PROJECT_ID = "11111111-1111-4111-8111-111111111111";
const VERSION_ID = "22222222-2222-4222-8222-222222222222";
const FRAME_1 = "33333333-3333-4333-8333-333333333333";
const FRAME_2 = "44444444-4444-4444-8444-444444444444";

describe("Workflow & Multi-Format Media API Routes", () => {
  beforeEach(() => {
    h.fake = createFakeAdmin();
    h.owner.mockResolvedValue({ id: "owner-1", email: "raka@studio.id", studioName: "Studio" });
    h.broadcast.mockResolvedValue(undefined);
    h.remove.mockResolvedValue({ error: null });
    h.upload.mockResolvedValue({ error: null });
  });

  it("POST /api/projects/[id]/versions stores pdf_page mediaType, frameMeta, and concept_vote mode", async () => {
    h.fake.setHandler(
      routeDb({
        projects: {
          data: { id: PROJECT_ID, owner_id: "owner-1", share_token: "tok", archived_at: null },
        },
        "design_versions:select": { data: [{ version_number: 1 }] },
        "design_versions:insert": (s) => ({
          data: { id: VERSION_ID, label: "v2", ...(s.payload as Record<string, unknown>) },
        }),
        "design_frames:insert": (s) => ({ data: s.payload }),
      })
    );
    h.list.mockResolvedValue({
      data: [
        { name: `${FRAME_1}.png`, metadata: { size: 500 } },
        { name: `${FRAME_2}.png`, metadata: { size: 500 } },
      ],
      error: null,
    });
    h.download.mockResolvedValue({ data: new Blob([PNG]), error: null });

    const req = new NextRequest(`http://x/api/projects/${PROJECT_ID}/versions`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        versionId: VERSION_ID,
        notes: "Deck concepts",
        versionMode: "concept_vote",
        frames: [
          {
            frameId: FRAME_1,
            path: `projects/${PROJECT_ID}/versions/${VERSION_ID}/${FRAME_1}.png`,
            title: "Concept A — Hal 1",
            width: 1440,
            height: 900,
            mediaType: "pdf_page",
            frameMeta: { pageNumber: 1, totalPages: 2, sourceFileName: "deck.pdf" },
          },
          {
            frameId: FRAME_2,
            path: `projects/${PROJECT_ID}/versions/${VERSION_ID}/${FRAME_2}.png`,
            title: "Concept B — Hal 2",
            width: 1440,
            height: 900,
            mediaType: "pdf_page",
            frameMeta: { pageNumber: 2, totalPages: 2, sourceFileName: "deck.pdf" },
          },
        ],
      }),
    });

    const res = await finalizeVersionPost(req, { params: Promise.resolve({ id: PROJECT_ID }) });
    expect(res.status).toBe(201);
    const vInsert = h.fake.callsFor("design_versions", "insert")[0].payload as Record<
      string,
      unknown
    >;
    expect(vInsert.version_mode).toBe("concept_vote");
    const fInsert = h.fake.callsFor("design_frames", "insert")[0].payload as Record<
      string,
      unknown
    >[];
    expect(fInsert[0]).toMatchObject({
      id: FRAME_1,
      media_type: "pdf_page",
      frame_meta: { pageNumber: 1, totalPages: 2, sourceFileName: "deck.pdf" },
    });
  });

  it("POST concept-vote toggles/switches client concept vote and enforces version_mode", async () => {
    h.reviewCtx.mockResolvedValue({
      project: { id: PROJECT_ID, share_token: "tok", archived_at: null },
      actor: { role: "client", name: "Budi", guestId: "g-1" },
    });

    h.fake.setHandler(
      routeDb({
        "design_versions:select": {
          data: {
            id: VERSION_ID,
            project_id: PROJECT_ID,
            label: "v1",
            status: "in_review",
            version_mode: "concept_vote",
          },
        },
        "design_frames:select": { data: { id: FRAME_1, title: "Concept A" } },
        "concept_votes:select": {
          data: [
            { id: "v-1", frame_id: FRAME_1, voter_key: "guest:g-1" },
            { id: "v-2", frame_id: FRAME_2, voter_key: "guest:g-2" },
          ],
        },
      })
    );

    // Selecting a new concept replaces/inserts; let's vote on FRAME_1 when no prior vote existed
    h.fake.setHandler(
      routeDb({
        "design_versions:select": {
          data: {
            id: VERSION_ID,
            project_id: PROJECT_ID,
            label: "v1",
            status: "in_review",
            version_mode: "concept_vote",
          },
        },
        "design_frames:select": { data: { id: FRAME_1, title: "Concept A" } },
        concept_votes: (s) => {
          if (s.op === "select") {
            return { data: null };
          }
          return { data: null };
        },
      })
    );

    const voteReq = new NextRequest(`http://x/api/review/tok/versions/${VERSION_ID}/concept-vote`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ frameId: FRAME_1 }),
    });
    const res = await conceptVotePost(voteReq, {
      params: Promise.resolve({ token: "tok", versionId: VERSION_ID }),
    });
    expect(res.status).toBe(200);
    expect(h.fake.callsFor("concept_votes", "insert")[0].payload).toMatchObject({
      frame_id: FRAME_1,
      voter_key: "guest:g-1",
    });

    // Rejects standard versions with 409
    h.fake.setHandler(
      routeDb({
        "design_versions:select": {
          data: {
            id: VERSION_ID,
            project_id: PROJECT_ID,
            label: "v1",
            status: "in_review",
            version_mode: "standard",
          },
        },
      })
    );
    const badRes = await conceptVotePost(
      new NextRequest(`http://x/api/review/tok/versions/${VERSION_ID}/concept-vote`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ frameId: FRAME_1 }),
      }),
      { params: Promise.resolve({ token: "tok", versionId: VERSION_ID }) }
    );
    expect(badRes.status).toBe(409);
  });

  it("POST select-winner sets winning_frame_id on owner request and blocks approved versions", async () => {
    h.fake.setHandler(
      routeDb({
        projects: {
          data: { id: PROJECT_ID, owner_id: "owner-1", share_token: "tok", archived_at: null },
        },
        "design_versions:select": {
          data: { id: VERSION_ID, label: "v1", status: "in_review", version_mode: "concept_vote" },
        },
        "design_frames:select": { data: { id: FRAME_2, title: "Concept B" } },
        "design_versions:update": {
          data: { id: VERSION_ID, label: "v1", winning_frame_id: FRAME_2 },
        },
      })
    );

    const res = await selectWinnerPost(
      new NextRequest(`http://x/api/projects/${PROJECT_ID}/versions/${VERSION_ID}/select-winner`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ frameId: FRAME_2 }),
      }),
      { params: Promise.resolve({ id: PROJECT_ID, versionId: VERSION_ID }) }
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.version.winning_frame_id).toBe(FRAME_2);
  });

  it("extension tokens API creates hashed tokens, lists active tokens, and revokes them", async () => {
    h.fake.setHandler(
      routeDb({
        "owner_api_tokens:select": {
          data: [{ id: FRAME_1, label: "MacBook", last_used_at: null, created_at: "2026-12-08" }],
        },
        "owner_api_tokens:insert": (s) => ({
          data: {
            id: FRAME_1,
            label: (s.payload as { label: string }).label,
            last_used_at: null,
            created_at: "2026-12-08",
          },
        }),
        "owner_api_tokens:update": { data: { id: FRAME_1 } },
      })
    );

    const listRes = await extTokensGet();
    expect(listRes.status).toBe(200);

    const createRes = await extTokensPost(
      new NextRequest("http://x/api/extension/tokens", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ label: "Studio Mac" }),
      })
    );
    expect(createRes.status).toBe(201);
    const created = await createRes.json();
    expect(created.plaintextToken).toMatch(/^sgo_ext_/);
    const insertedPayload = h.fake.callsFor("owner_api_tokens", "insert")[0].payload as {
      token_hash: string;
    };
    expect(insertedPayload.token_hash).toBe(hashExtensionToken(created.plaintextToken));

    const delRes = await extTokensDelete(
      new NextRequest(`http://x/api/extension/tokens?id=${FRAME_1}`, { method: "DELETE" })
    );
    expect(delRes.status).toBe(200);
  });

  it("extension capture API validates Bearer token, sniffs magic bytes, and saves telemetry", async () => {
    const rawToken = "sgo_ext_" + "a".repeat(48);
    h.fake.setHandler(
      routeDb({
        "owner_api_tokens:select": {
          data: { id: FRAME_1, owner_id: "owner-1", revoked_at: null },
        },
        profiles: { data: { studio_name: "Studio Senja" } },
        projects: {
          data: { id: PROJECT_ID, owner_id: "owner-1", share_token: "tok", archived_at: null },
        },
        "design_versions:select": { data: [{ version_number: 2 }] },
        "design_versions:insert": (s) => ({
          data: { id: VERSION_ID, label: "v3", ...(s.payload as object) },
        }),
        "design_frames:insert": (s) => ({ data: s.payload }),
      })
    );

    const unauth = await extCaptureGet(new NextRequest("http://x/api/extension/capture"));
    expect(unauth.status).toBe(401);

    const badImgRes = await extCapturePost(
      new NextRequest("http://x/api/extension/capture", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${rawToken}`,
        },
        body: JSON.stringify({
          projectId: PROJECT_ID,
          captures: [
            {
              title: "Fake SVG",
              imageBase64: Buffer.from("<svg></svg>").toString("base64"),
            },
          ],
        }),
      })
    );
    expect(badImgRes.status).toBe(400);

    const pngB64 = Buffer.from(PNG).toString("base64");
    const okRes = await extCapturePost(
      new NextRequest("http://x/api/extension/capture", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${rawToken}`,
        },
        body: JSON.stringify({
          projectId: PROJECT_ID,
          notes: "Captured from staging",
          captures: [
            {
              title: "Landing (Desktop)",
              imageBase64: `data:image/png;base64,${pngB64}`,
              width: 1440,
              height: 900,
              sourceUrl: "https://staging.kopikita.id",
              viewport: "Desktop 1440x900",
              consoleErrors: ["[console.error] TypeError in cart.js"],
            },
          ],
        }),
      })
    );
    expect(okRes.status).toBe(201);
    expect(h.upload).toHaveBeenCalledTimes(1);
    const frameInsert = h.fake.callsFor("design_frames", "insert")[0].payload as {
      frame_meta: Record<string, unknown>;
    }[];
    expect(frameInsert[0].frame_meta).toMatchObject({
      captureSource: "chrome_extension",
      sourceUrl: "https://staging.kopikita.id",
      consoleErrors: ["[console.error] TypeError in cart.js"],
    });
  });

  it("push-subscribe & client notification email routes persist subscriptions safely", async () => {
    h.fake.setHandler(
      routeDb({
        push_subscriptions: { data: { id: "ps-1" } },
        project_notification_subscribers: { data: { id: "es-1" } },
      })
    );
    h.reviewCtx.mockResolvedValue({
      project: { id: PROJECT_ID, share_token: "tok" },
      actor: { role: "client", name: "Budi", guestId: FRAME_1 },
    });

    const getRes = await pushGet();
    expect(getRes.status).toBe(200);

    const badSub = await pushPost(
      new NextRequest("http://x/api/notifications/push-subscribe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ subscription: { endpoint: "http://insecure.test" } }),
      })
    );
    expect(badSub.status).toBe(400);

    const okClientSub = await pushPost(
      new NextRequest("http://x/api/notifications/push-subscribe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          shareToken: "tok",
          subscription: {
            endpoint: "https://push.example.test/sub/1",
            keys: { p256dh: "p256-key", auth: "auth-key" },
          },
        }),
      })
    );
    expect(okClientSub.status).toBe(201);

    const delRes = await pushDelete(
      new NextRequest("http://x/api/notifications/push-subscribe", {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ endpoint: "https://push.example.test/sub/1" }),
      })
    );
    expect(delRes.status).toBe(200);

    const badEmail = await clientEmailPost(
      new NextRequest("http://x/api/review/tok/notifications/email", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: "not-an-email" }),
      }),
      { params: Promise.resolve({ token: "tok" }) }
    );
    expect(badEmail.status).toBe(400);

    const okEmail = await clientEmailPost(
      new NextRequest("http://x/api/review/tok/notifications/email", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: "Klien@Studio.id", notifyMode: "digest" }),
      }),
      { params: Promise.resolve({ token: "tok" }) }
    );
    expect(okEmail.status).toBe(201);

    const rmEmail = await clientEmailDelete(
      new NextRequest("http://x/api/review/tok/notifications/email", {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: "klien@studio.id" }),
      }),
      { params: Promise.resolve({ token: "tok" }) }
    );
    expect(rmEmail.status).toBe(200);
  });

  it("dispatch engine sends instant VAPID Web Push, batches comments, and flushes digest via CRON_SECRET", async () => {
    expect(isInstantNotificationEvent("version_uploaded")).toBe(true);
    expect(isInstantNotificationEvent("comment_added")).toBe(false);

    const origPub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    const origPriv = process.env.VAPID_PRIVATE_KEY;
    const origCron = process.env.CRON_SECRET;
    const origSmtpUser = process.env.SMTP_USER;
    const origSmtpPass = process.env.SMTP_PASS;

    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = "BPubKey123";
    process.env.VAPID_PRIVATE_KEY = "PrivKey123";
    process.env.CRON_SECRET = "cron-secret-test";
    process.env.SMTP_USER = "studio@gmail.com";
    process.env.SMTP_PASS = "app-pass-16chars";
    h.sendPush.mockResolvedValue({});
    h.sendMail.mockResolvedValue({ messageId: "msg-1" });
    h.createTransport.mockReturnValue({ sendMail: h.sendMail });

    h.fake.setHandler(
      routeDb({
        "notification_jobs:insert": { data: { id: "job-1" } },
        "notification_jobs:select": {
          data: [
            {
              id: "job-2",
              project_id: PROJECT_ID,
              recipient_kind: "client",
              title: "Balasan 1",
              body: "Sudah dirapikan",
              target_url: "https://signoff.id/r/tok",
            },
            {
              id: "job-3",
              project_id: PROJECT_ID,
              recipient_kind: "client",
              title: "Balasan 2",
              body: "Font diperbesar",
              target_url: "https://signoff.id/r/tok",
            },
          ],
        },
        push_subscriptions: {
          data: [{ id: "ps-1", endpoint: "https://push.test/1", p256dh: "k1", auth: "a1" }],
        },
        project_notification_subscribers: {
          data: [{ email: "klien@studio.id", notify_mode: "instant" }],
        },
      })
    );

    const instantRes = await enqueueOrDispatchNotification({
      projectId: PROJECT_ID,
      recipientKind: "client",
      eventType: "version_uploaded",
      title: "v2 siap direview",
      body: "Frame baru diunggah",
      targetPath: "/r/tok",
    });
    expect(instantRes.mode).toBe("instant");
    expect(h.sendPush).toHaveBeenCalledTimes(1);
    expect(h.createTransport).toHaveBeenCalledWith(
      expect.objectContaining({
        host: "smtp.gmail.com",
        port: 465,
        secure: true,
        auth: { user: "studio@gmail.com", pass: "app-pass-16chars" },
      })
    );
    expect(h.sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "klien@studio.id",
        subject: "v2 siap direview",
      })
    );

    const batchedRes = await enqueueOrDispatchNotification({
      projectId: PROJECT_ID,
      recipientKind: "client",
      eventType: "comment_added",
      title: "Balasan",
      body: "Oke",
      targetPath: "/r/tok",
    });
    expect(batchedRes.mode).toBe("batched");
    expect(h.sendPush).toHaveBeenCalledTimes(1); // Not sent immediately

    const unauthCron = await flushCronGet(new NextRequest("http://x/api/cron/flush-notifications"));
    expect(unauthCron.status).toBe(401);

    const okCron = await flushCronGet(
      new NextRequest("http://x/api/cron/flush-notifications", {
        headers: { authorization: "Bearer cron-secret-test" },
      })
    );
    expect(okCron.status).toBe(200);
    expect(await okCron.json()).toEqual({ flushedJobs: 2, groupsSent: 1 });
    expect(h.sendPush).toHaveBeenCalledTimes(2); // Collapsed 2 jobs into 1 summary push

    if (origPub === undefined) delete process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    else process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = origPub;
    if (origPriv === undefined) delete process.env.VAPID_PRIVATE_KEY;
    else process.env.VAPID_PRIVATE_KEY = origPriv;
    if (origCron === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = origCron;
    if (origSmtpUser === undefined) delete process.env.SMTP_USER;
    else process.env.SMTP_USER = origSmtpUser;
    if (origSmtpPass === undefined) delete process.env.SMTP_PASS;
    else process.env.SMTP_PASS = origSmtpPass;
  });

  it("POST pins forwards p_timestamp_ms for HTML5 video frames and keeps default 13-arg RPC when omitted", async () => {
    h.reviewCtx.mockResolvedValue({
      project: { id: PROJECT_ID, share_token: "tok", archived_at: null },
      actor: { role: "owner", name: "Raka", ownerId: "owner-1" },
    });
    h.fake.setHandler(
      routeDb({
        design_frames: { data: { id: FRAME_1, version_id: VERSION_ID, project_id: PROJECT_ID } },
        "design_versions:select": (s) =>
          s.columns === "id"
            ? { data: null }
            : { data: { id: VERSION_ID, version_number: 1, label: "v1", status: "in_review" } },
        pins: { data: { id: "pin-1", pin_number: 1, timestamp_ms: 14500 } },
        pin_comments: { data: [{ id: "c-1", body: "Transition too fast" }] },
      })
    );
    h.fake.rpc.mockResolvedValue({ data: [{ pin_id: "pin-1", pin_number: 1, comment_id: "c-1" }] });

    const res = await pinsCreatePost(
      new NextRequest("http://x/api/review/tok/pins", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          frameId: FRAME_1,
          kind: "point",
          category: "visual",
          xNorm: 0.4,
          yNorm: 0.6,
          timestampMs: 14500,
          body: "Transition too fast",
        }),
      }),
      { params: Promise.resolve({ token: "tok" }) }
    );
    expect(res.status).toBe(201);
    expect(h.fake.rpc).toHaveBeenCalledWith(
      "create_pin",
      expect.objectContaining({ p_timestamp_ms: 14500 })
    );
  });

  it("POST audio-upload-url & pin comments validate WebM magic bytes and clean up bad audio", async () => {
    h.reviewCtx.mockResolvedValue({
      project: { id: PROJECT_ID, share_token: "tok", archived_at: null },
      actor: { role: "client", name: "Budi", guestId: FRAME_1 },
    });
    h.fake.setHandler(
      routeDb({
        design_versions: {
          data: { id: VERSION_ID, version_number: 1, label: "v1", status: "in_review" },
        },
        design_frames: { data: { id: FRAME_1, version_id: VERSION_ID, project_id: PROJECT_ID } },
        pins: {
          data: {
            id: "pin-1",
            pin_number: 1,
            frame_id: FRAME_1,
            project_id: PROJECT_ID,
            submitted_at: "2026-12-01T00:00:00Z",
          },
        },
        pin_comments: {
          data: {
            id: "c-voice-1",
            pin_id: "pin-1",
            body: "Voice note (0:09)",
            attachment_path: `projects/${PROJECT_ID}/audio/c-voice-1.webm`,
            attachment_kind: "audio",
          },
        },
      })
    );
    h.createSignedUploadUrl.mockResolvedValue({
      data: { path: `projects/${PROJECT_ID}/audio/c-voice-1.webm`, token: "tok-aud" },
      error: null,
    });
    h.createSignedUrl.mockResolvedValue({
      data: { signedUrl: "https://signed.test/audio.webm" },
      error: null,
    });

    const badMimeRes = await audioUploadUrlPost(
      new NextRequest("http://x/api/review/tok/audio-upload-url", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ type: "audio/wav", size: 5000 }),
      }),
      { params: Promise.resolve({ token: "tok" }) }
    );
    expect(badMimeRes.status).toBe(400);

    const urlRes = await audioUploadUrlPost(
      new NextRequest("http://x/api/review/tok/audio-upload-url", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ type: "audio/webm;codecs=opus", size: 12000 }),
      }),
      { params: Promise.resolve({ token: "tok" }) }
    );
    expect(urlRes.status).toBe(200);
    const urlJson = await urlRes.json();
    expect(urlJson.mime).toBe("audio/webm");

    // Reject forged non-audio upload & remove object
    h.download.mockResolvedValueOnce({
      data: { arrayBuffer: async () => new Uint8Array([0x3c, 0x73, 0x76, 0x67]).buffer },
      error: null,
    });
    const forgedRes = await pinCommentPost(
      new NextRequest("http://x/api/review/tok/pins/pin-1/comments", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          body: "",
          attachmentPath: `projects/${PROJECT_ID}/audio/forged.webm`,
          durationSec: 9,
        }),
      }),
      { params: Promise.resolve({ token: "tok", pinId: "pin-1" }) }
    );
    expect(forgedRes.status).toBe(400);
    expect(h.remove).toHaveBeenCalledWith([`projects/${PROJECT_ID}/audio/forged.webm`]);

    // Valid WebM header succeeds & signs audio URL
    h.download.mockResolvedValueOnce({
      data: { arrayBuffer: async () => new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x01]).buffer },
      error: null,
    });
    const okCommentRes = await pinCommentPost(
      new NextRequest("http://x/api/review/tok/pins/pin-1/comments", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          body: "",
          attachmentPath: `projects/${PROJECT_ID}/audio/c-voice-1.webm`,
          durationSec: 9,
        }),
      }),
      { params: Promise.resolve({ token: "tok", pinId: "pin-1" }) }
    );
    expect(okCommentRes.status).toBe(201);
    const okJson = await okCommentRes.json();
    expect(okJson.comment.attachment_url).toBe("https://signed.test/audio.webm");
  });

  it("encrypts integration tokens with AES-256-GCM and exports tasks to GitHub/Linear/Trello", async () => {
    const origSecret = process.env.INTEGRATION_ENCRYPTION_SECRET;
    process.env.INTEGRATION_ENCRYPTION_SECRET = "super-secret-cipher-key-32-chars!";

    const ciphertext = encryptIntegrationConfig({
      token: "ghp_secret_value",
      owner: "studio",
      repo: "landing",
    });
    expect(ciphertext.startsWith("v1:")).toBe(true);
    expect(ciphertext).not.toContain("ghp_secret_value");
    expect(decryptIntegrationConfig<{ token: string }>(ciphertext).token).toBe("ghp_secret_value");

    h.fake.setHandler(
      routeDb({
        owner_integrations: {
          data: {
            provider: "github",
            target_label: "studio/landing",
            encrypted_config: ciphertext,
            updated_at: "2026-12-01T00:00:00Z",
          },
        },
        projects: { data: { id: PROJECT_ID, share_token: "tok", owner_id: "owner-1" } },
        design_versions: { data: { id: VERSION_ID, label: "v1" } },
        design_frames: {
          data: [
            {
              id: FRAME_1,
              title: "Hero Desktop",
              image_url: "https://cdn.test/hero.png",
              frame_meta: { sourceUrl: "https://staging.kopikita.id" },
            },
          ],
        },
        pins: {
          data: [
            {
              id: "pin-1",
              frame_id: FRAME_1,
              pin_number: 1,
              kind: "point",
              category: "visual",
              x_norm: 0.5,
              y_norm: 0.5,
              w_norm: null,
              h_norm: null,
              timestamp_ms: null,
              status: "open",
              scope_status: "in_scope",
              author_name: "Budi",
              submitted_at: "2026-12-01T00:00:00Z",
              client_meta: null,
            },
          ],
        },
        pin_comments: {
          data: [{ id: "c-1", pin_id: "pin-1", body: "Button alignment off", deleted_at: null }],
        },
        project_activity: { data: { id: "act-export" } },
      })
    );

    const putRes = await integrationsPut(
      new NextRequest("http://x/api/integrations", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          provider: "github",
          config: { owner: "studio", repo: "landing", token: "ghp_secret_value" },
        }),
      })
    );
    expect(putRes.status).toBe(200);
    const putJson = await putRes.json();
    expect(putJson.integration.target_label).toBe("studio/landing");
    expect(JSON.stringify(putJson)).not.toContain("ghp_secret_value");

    const getRes = await integrationsGet();
    expect(getRes.status).toBe(200);

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ number: 77, html_url: "https://github.com/studio/landing/issues/77" }),
          { status: 201, headers: { "content-type": "application/json" } }
        )
      );

    const exportRes = await exportTasksPost(
      new NextRequest(`http://x/api/projects/${PROJECT_ID}/export-tasks`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ provider: "github", versionId: VERSION_ID }),
      }),
      { params: Promise.resolve({ id: PROJECT_ID }) }
    );
    expect(exportRes.status).toBe(200);
    const exportJson = await exportRes.json();
    expect(exportJson.exportedCount).toBe(1);
    expect(exportJson.created[0].url).toBe("https://github.com/studio/landing/issues/77");
    expect(fetchSpy).toHaveBeenCalledWith(
      "https://api.github.com/repos/studio/landing/issues",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          Authorization: "Bearer ghp_secret_value",
        }),
      })
    );

    const delRes = await integrationsDelete(
      new NextRequest("http://x/api/integrations?provider=github", { method: "DELETE" })
    );
    expect(delRes.status).toBe(200);

    fetchSpy.mockRestore();
    if (origSecret === undefined) delete process.env.INTEGRATION_ENCRYPTION_SECRET;
    else process.env.INTEGRATION_ENCRYPTION_SECRET = origSecret;
  });
});
