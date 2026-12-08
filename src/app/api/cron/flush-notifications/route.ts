import crypto from "node:crypto";
import { type NextRequest, NextResponse } from "next/server";
import { flushPendingNotifications } from "@/lib/notifications/dispatch";

/**
 * Flushes due batched notification digest jobs (3–5 min window) protected by CRON_SECRET.
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json({ error: "Cron tidak dikonfigurasi." }, { status: 503 });
  }
  const given = req.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  const ok =
    given.length === expected.length &&
    crypto.timingSafeEqual(Buffer.from(given), Buffer.from(expected));
  if (!ok) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const result = await flushPendingNotifications();
    return NextResponse.json(result);
  } catch (err) {
    console.error("[cron] flush-notifications failed", err);
    return NextResponse.json({ error: "Flush notifikasi gagal." }, { status: 500 });
  }
}
