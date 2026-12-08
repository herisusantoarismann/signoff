import { type NextRequest, NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { handleApiError } from "@/lib/supabase/http";
import { requireReviewContext } from "@/lib/supabase/review-http";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Optional zero-login email notification opt-in for clients on `/r/[token]`
 * (for iOS Safari users without Home Screen PWA install or blocked push browsers).
 */
export async function POST(req: NextRequest, context: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await context.params;
    const ctx = await requireReviewContext(token);
    if ("response" in ctx) return ctx.response;

    const body = await req.json().catch(() => null);
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    if (!email || email.length > 254 || !EMAIL_RE.test(email)) {
      return NextResponse.json({ error: "Masukkan alamat email yang valid." }, { status: 400 });
    }

    const notifyMode = body?.notifyMode === "digest" ? "digest" : "instant";
    const admin = createAdminSupabaseClient();
    const { error } = await admin.from("project_notification_subscribers").upsert(
      {
        project_id: ctx.project.id,
        guest_session_id: ctx.actor.guestId ?? null,
        email,
        notify_mode: notifyMode,
      },
      { onConflict: "project_id,email" }
    );
    if (error) throw error;

    return NextResponse.json({ subscribed: true, email, notifyMode }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(req: NextRequest, context: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await context.params;
    const ctx = await requireReviewContext(token);
    if ("response" in ctx) return ctx.response;

    const body = await req.json().catch(() => null);
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    if (!email) {
      return NextResponse.json({ error: "Email wajib diisi." }, { status: 400 });
    }

    const admin = createAdminSupabaseClient();
    await admin
      .from("project_notification_subscribers")
      .delete()
      .eq("project_id", ctx.project.id)
      .eq("email", email);

    return NextResponse.json({ subscribed: false });
  } catch (err) {
    return handleApiError(err);
  }
}
