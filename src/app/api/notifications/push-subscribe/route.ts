import { type NextRequest, NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { getAuthenticatedOwner } from "@/lib/security/actor";
import { handleApiError } from "@/lib/supabase/http";
import { requireReviewContext } from "@/lib/supabase/review-http";

function parseSubscription(body: unknown): {
  endpoint: string;
  p256dh: string;
  auth: string;
} | null {
  if (!body || typeof body !== "object") return null;
  const sub = (body as { subscription?: unknown }).subscription ?? body;
  if (!sub || typeof sub !== "object") return null;
  const obj = sub as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
  if (typeof obj.endpoint !== "string" || !obj.endpoint.startsWith("https://")) return null;
  if (
    typeof obj.keys?.p256dh !== "string" ||
    !obj.keys.p256dh.trim() ||
    typeof obj.keys?.auth !== "string" ||
    !obj.keys.auth.trim()
  ) {
    return null;
  }
  return {
    endpoint: obj.endpoint.trim().slice(0, 1000),
    p256dh: obj.keys.p256dh.trim().slice(0, 300),
    auth: obj.keys.auth.trim().slice(0, 200),
  };
}

export async function GET() {
  return NextResponse.json({
    vapidPublicKey: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? null,
    configured: Boolean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY),
  });
}

/**
 * Registers a browser Web Push subscription for either an authenticated owner (laptop/phone)
 * or a zero-login guest reviewer (bound cleanly to `shareToken` + guest cookie session).
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    const parsed = parseSubscription(body);
    if (!parsed) {
      return NextResponse.json({ error: "Data PushSubscription tidak valid." }, { status: 400 });
    }

    const shareToken =
      typeof (body as { shareToken?: unknown } | null)?.shareToken === "string"
        ? (body as { shareToken: string }).shareToken.trim()
        : null;

    const ua = req.headers.get("user-agent")?.slice(0, 120) ?? null;
    const admin = createAdminSupabaseClient();

    if (shareToken) {
      const ctx = await requireReviewContext(shareToken);
      if ("response" in ctx) return ctx.response;

      const row: {
        project_id: string;
        owner_id: string | null;
        guest_session_id: string | null;
        endpoint: string;
        p256dh: string;
        auth: string;
        user_agent_short: string | null;
      } =
        ctx.actor.role === "owner"
          ? {
              project_id: ctx.project.id,
              owner_id: ctx.actor.ownerId ?? null,
              guest_session_id: null,
              endpoint: parsed.endpoint,
              p256dh: parsed.p256dh,
              auth: parsed.auth,
              user_agent_short: ua,
            }
          : {
              project_id: ctx.project.id,
              owner_id: null,
              guest_session_id: ctx.actor.guestId ?? null,
              endpoint: parsed.endpoint,
              p256dh: parsed.p256dh,
              auth: parsed.auth,
              user_agent_short: ua,
            };

      const { error } = await admin
        .from("push_subscriptions")
        .upsert(row, { onConflict: "endpoint" });
      if (error) throw error;
      return NextResponse.json({ subscribed: true }, { status: 201 });
    }

    const owner = await getAuthenticatedOwner();
    if (!owner) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { error } = await admin.from("push_subscriptions").upsert(
      {
        owner_id: owner.id,
        project_id: null,
        guest_session_id: null,
        endpoint: parsed.endpoint,
        p256dh: parsed.p256dh,
        auth: parsed.auth,
        user_agent_short: ua,
      },
      { onConflict: "endpoint" }
    );
    if (error) throw error;
    return NextResponse.json({ subscribed: true }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    const endpoint = typeof body?.endpoint === "string" ? body.endpoint.trim() : "";
    if (!endpoint) {
      return NextResponse.json({ error: "Endpoint wajib diisi." }, { status: 400 });
    }

    const shareToken = typeof body?.shareToken === "string" ? body.shareToken.trim() : null;
    const admin = createAdminSupabaseClient();

    if (shareToken) {
      const ctx = await requireReviewContext(shareToken);
      if ("response" in ctx) return ctx.response;
      await admin
        .from("push_subscriptions")
        .delete()
        .eq("endpoint", endpoint)
        .eq("project_id", ctx.project.id);
      return NextResponse.json({ subscribed: false });
    }

    const owner = await getAuthenticatedOwner();
    if (!owner) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await admin
      .from("push_subscriptions")
      .delete()
      .eq("endpoint", endpoint)
      .eq("owner_id", owner.id);
    return NextResponse.json({ subscribed: false });
  } catch (err) {
    return handleApiError(err);
  }
}
