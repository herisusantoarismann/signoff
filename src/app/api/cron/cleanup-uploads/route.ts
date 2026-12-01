import crypto from "node:crypto";
import { type NextRequest, NextResponse } from "next/server";
import { cleanupOrphanUploads } from "@/lib/upload/orphan-cleanup";

/**
 * Daily job (see vercel.json) that deletes abandoned, never-finalized uploads older than 24 h.
 * Vercel Cron sends `Authorization: Bearer <CRON_SECRET>` when CRON_SECRET is set; any other
 * caller gets 401. Without CRON_SECRET configured the endpoint stays disabled.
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
    const result = await cleanupOrphanUploads();
    return NextResponse.json(result);
  } catch (err) {
    console.error("[cron] cleanup-uploads failed", err);
    return NextResponse.json({ error: "Cleanup gagal." }, { status: 500 });
  }
}
