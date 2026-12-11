import "server-only";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { canonicalUrl } from "@/lib/seo";

const INSTANT_EVENT_TYPES = new Set([
  "version_uploaded",
  "extension_captured",
  "version_approved",
  "change_order_proposed",
  "change_order_accepted",
  "invoice_created",
  "payment_proof_submitted",
  "payment_confirmed",
  "payment_rejected",
  "feedback_submitted",
]);

export const BATCH_WINDOW_MS = 4 * 60 * 1000;

export function hasNotificationChannelsConfigured(): boolean {
  const pushConfigured = Boolean(
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY
  );
  const emailConfigured = Boolean(process.env.SMTP_USER && process.env.SMTP_PASS);
  return pushConfigured || emailConfigured;
}

export function isInstantNotificationEvent(eventType: string): boolean {
  return INSTANT_EVENT_TYPES.has(eventType);
}

export interface NotificationDispatchInput {
  projectId: string;
  recipientKind: "owner" | "client";
  eventType: string;
  title: string;
  body: string;
  targetPath: string;
}

interface PushSubRow {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

async function sendWebPushBatch(
  subs: PushSubRow[],
  payload: { title: string; body: string; url: string; tag: string }
): Promise<number> {
  const pubKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privKey = process.env.VAPID_PRIVATE_KEY;
  if (!pubKey || !privKey || subs.length === 0) return 0;

  const subject =
    process.env.VAPID_SUBJECT || `mailto:noreply@${new URL(canonicalUrl("/")).hostname}`;
  const webPushMod = await import("web-push");
  const webPush = webPushMod.default ?? webPushMod;
  webPush.setVapidDetails(subject, pubKey, privKey);

  const admin = createAdminSupabaseClient();
  const expiredIds: string[] = [];
  let sentCount = 0;

  for (const sub of subs) {
    try {
      await webPush.sendNotification(
        {
          endpoint: sub.endpoint,
          keys: { p256dh: sub.p256dh, auth: sub.auth },
        },
        JSON.stringify(payload)
      );
      sentCount += 1;
    } catch (err) {
      const statusCode = (err as { statusCode?: number } | null)?.statusCode;
      if (statusCode === 404 || statusCode === 410) {
        expiredIds.push(sub.id);
      }
    }
  }

  if (expiredIds.length > 0) {
    await admin.from("push_subscriptions").delete().in("id", expiredIds);
  }
  return sentCount;
}

async function sendEmailFallback(
  emails: string[],
  subject: string,
  textBody: string,
  targetUrl: string
): Promise<number> {
  const smtpUser = process.env.SMTP_USER?.trim();
  const smtpPass = process.env.SMTP_PASS?.trim();
  if (!smtpUser || !smtpPass || emails.length === 0) return 0;

  const host = process.env.SMTP_HOST?.trim() || "smtp.gmail.com";
  const parsedPort = Number(process.env.SMTP_PORT || 465);
  const port = Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 465;
  const from = process.env.NOTIFY_FROM_EMAIL?.trim() || `SignOff <${smtpUser}>`;

  try {
    const nodemailerMod = await import("nodemailer");
    const nodemailer = nodemailerMod.default ?? nodemailerMod;
    const transporter = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: { user: smtpUser, pass: smtpPass },
    });

    let sent = 0;
    for (const to of emails) {
      try {
        await transporter.sendMail({
          from,
          to,
          subject,
          text: `${textBody}\n\nOpen SignOff: ${targetUrl}`,
        });
        sent += 1;
      } catch {
        // Best-effort single recipient delivery
      }
    }
    return sent;
  } catch {
    return 0;
  }
}

async function deliverToRecipients(
  projectId: string,
  recipientKind: "owner" | "client",
  payload: { title: string; body: string; targetUrl: string; tag: string }
): Promise<void> {
  const admin = createAdminSupabaseClient();

  if (recipientKind === "owner") {
    const { data: project } = await admin
      .from("projects")
      .select("owner_id")
      .eq("id", projectId)
      .maybeSingle();
    if (!project) return;

    const { data: subs } = await admin
      .from("push_subscriptions")
      .select("id, endpoint, p256dh, auth")
      .eq("owner_id", project.owner_id);
    await sendWebPushBatch((subs ?? []) as PushSubRow[], {
      title: payload.title,
      body: payload.body,
      url: payload.targetUrl,
      tag: payload.tag,
    });
    return;
  }

  const [subsRes, emailsRes] = await Promise.all([
    admin
      .from("push_subscriptions")
      .select("id, endpoint, p256dh, auth")
      .eq("project_id", projectId),
    admin.from("project_notification_subscribers").select("email").eq("project_id", projectId),
  ]);

  await sendWebPushBatch((subsRes.data ?? []) as PushSubRow[], {
    title: payload.title,
    body: payload.body,
    url: payload.targetUrl,
    tag: payload.tag,
  });

  const emails = ((emailsRes.data ?? []) as { email: string }[])
    .map((r) => r.email)
    .filter(Boolean);
  await sendEmailFallback(emails, payload.title, payload.body, payload.targetUrl);
}

/**
 * Dispatches high-signal events immediately to subscribed HP/laptop browsers & email fallbacks,
 * while batching noisy events (`comment_added`, `pin_resolved`) into a 4-minute digest queue.
 */
export async function enqueueOrDispatchNotification(
  input: NotificationDispatchInput
): Promise<{ mode: "instant" | "batched"; skippedUnconfigured?: boolean }> {
  if (!hasNotificationChannelsConfigured()) {
    return {
      mode: isInstantNotificationEvent(input.eventType) ? "instant" : "batched",
      skippedUnconfigured: true,
    };
  }
  const admin = createAdminSupabaseClient();
  const targetUrl = canonicalUrl(input.targetPath);
  const now = new Date();
  const instant = isInstantNotificationEvent(input.eventType);

  const { data: inserted } = await admin
    .from("notification_jobs")
    .insert({
      project_id: input.projectId,
      recipient_kind: input.recipientKind,
      event_type: input.eventType,
      title: input.title.slice(0, 120),
      body: input.body.slice(0, 240),
      target_url: targetUrl,
      scheduled_for: (instant ? now : new Date(now.getTime() + BATCH_WINDOW_MS)).toISOString(),
      sent_at: instant ? now.toISOString() : null,
    })
    .select("id")
    .maybeSingle();

  if (instant) {
    await deliverToRecipients(input.projectId, input.recipientKind, {
      title: input.title,
      body: input.body,
      targetUrl,
      tag: `signoff-${input.projectId}`,
    });
    if (inserted?.id) {
      await admin
        .from("notification_jobs")
        .update({ sent_at: new Date().toISOString() })
        .eq("id", inserted.id);
    }
    return { mode: "instant" };
  }

  return { mode: "batched" };
}

/**
 * Flushes due batched notifications, collapsing multiple updates per project+recipient into one summary.
 */
export async function flushPendingNotifications(): Promise<{
  flushedJobs: number;
  groupsSent: number;
}> {
  const admin = createAdminSupabaseClient();
  const nowIso = new Date().toISOString();
  const { data: dueJobs, error } = await admin
    .from("notification_jobs")
    .select("id, project_id, recipient_kind, title, body, target_url")
    .is("sent_at", null)
    .lte("scheduled_for", nowIso)
    .order("created_at", { ascending: true })
    .limit(200);

  if (error) throw error;
  const rows = (dueJobs ?? []) as {
    id: string;
    project_id: string;
    recipient_kind: "owner" | "client";
    title: string;
    body: string;
    target_url: string;
  }[];

  if (rows.length === 0) return { flushedJobs: 0, groupsSent: 0 };

  const grouped = new Map<string, typeof rows>();
  for (const row of rows) {
    const key = `${row.project_id}:${row.recipient_kind}`;
    const list = grouped.get(key) ?? [];
    list.push(row);
    grouped.set(key, list);
  }

  let groupsSent = 0;
  for (const group of grouped.values()) {
    const first = group[0];
    const summaryTitle =
      group.length === 1 ? first.title : `${group.length} pembaruan baru di SignOff`;
    const summaryBody =
      group.length === 1
        ? first.body
        : group
            .slice(0, 3)
            .map((g) => g.body)
            .join(" · ");

    await deliverToRecipients(first.project_id, first.recipient_kind, {
      title: summaryTitle,
      body: summaryBody,
      targetUrl: first.target_url,
      tag: `signoff-digest-${first.project_id}`,
    });

    await admin
      .from("notification_jobs")
      .update({ sent_at: nowIso })
      .in(
        "id",
        group.map((g) => g.id)
      );
    groupsSent += 1;
  }

  return { flushedJobs: rows.length, groupsSent };
}
