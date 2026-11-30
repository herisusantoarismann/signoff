import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { getRequestIp } from "@/lib/security/actor";
import {
  createGuestToken,
  guestCookieName,
  hashClientIp,
  validateGuestName,
  verifyGuestToken,
  verifyPasscode,
} from "@/lib/security/guest-session";
import { handleApiError } from "@/lib/supabase/http";

/** Wrong passcodes allowed per IP + project inside the window. */
const MAX_FAILED_ATTEMPTS = 5;
/** Wrong passcodes allowed per project across ALL IPs inside the window (distributed guessing). */
const MAX_PROJECT_FAILED_ATTEMPTS = 50;
const WINDOW_MINUTES = 15;

function rateLimited() {
  return NextResponse.json(
    {
      error: `Terlalu banyak percobaan passcode. Coba lagi dalam ${WINDOW_MINUTES} menit.`,
      code: "RATE_LIMITED",
    },
    { status: 429 }
  );
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    const admin = createAdminSupabaseClient();
    const { data: project } = await admin
      .from("projects")
      .select("id, share_token, passcode_hash")
      .eq("share_token", token)
      .maybeSingle();

    if (!project) {
      return NextResponse.json({ error: "Link review tidak ditemukan." }, { status: 404 });
    }

    const body = await req.json().catch(() => ({}));
    const guestName = validateGuestName(typeof body.guestName === "string" ? body.guestName : "");
    if (!guestName) {
      return NextResponse.json(
        { error: "Nama kamu wajib diisi (1–40 karakter)." },
        { status: 400 }
      );
    }

    const ipHash = hashClientIp(getRequestIp(req));

    if (project.passcode_hash) {
      // Record the attempt as failed BEFORE counting. Parallel requests each insert first, so the
      // k-th request always counts at least k rows: a burst cannot slip past the limit.
      const { data: attempt } = await admin
        .from("join_attempts")
        .insert({ project_id: project.id, ip_hash: ipHash, success: false })
        .select("id")
        .single();

      const cutoff = new Date(Date.now() - WINDOW_MINUTES * 60 * 1000).toISOString();
      const [{ count: ipFails }, { count: projectFails }] = await Promise.all([
        admin
          .from("join_attempts")
          .select("id", { count: "exact", head: true })
          .eq("project_id", project.id)
          .eq("ip_hash", ipHash)
          .eq("success", false)
          .gte("attempted_at", cutoff),
        admin
          .from("join_attempts")
          .select("id", { count: "exact", head: true })
          .eq("project_id", project.id)
          .eq("success", false)
          .gte("attempted_at", cutoff),
      ]);

      const ipCount = ipFails ?? MAX_FAILED_ATTEMPTS + 1;
      const projectCount = projectFails ?? MAX_PROJECT_FAILED_ATTEMPTS + 1;
      if (ipCount > MAX_FAILED_ATTEMPTS || projectCount > MAX_PROJECT_FAILED_ATTEMPTS) {
        return rateLimited();
      }

      const passcode = typeof body.passcode === "string" ? body.passcode.trim() : "";
      if (!verifyPasscode(passcode, project.passcode_hash)) {
        const remaining = Math.max(0, MAX_FAILED_ATTEMPTS - ipCount);
        if (remaining === 0) return rateLimited();
        return NextResponse.json(
          {
            error: `Passcode salah. Sisa percobaan: ${remaining} dari ${MAX_FAILED_ATTEMPTS}.`,
            remaining,
          },
          { status: 401 }
        );
      }

      if (attempt?.id) {
        await admin.from("join_attempts").update({ success: true }).eq("id", attempt.id);
      }
    } else {
      await admin.from("join_attempts").insert({
        project_id: project.id,
        ip_hash: ipHash,
        success: true,
      });
    }

    // Re-joining (e.g. "Ganti nama") keeps the same guestId, so the guest keeps their drafts and
    // the right to edit their own comments and reopen their own pins.
    let guestId: string = crypto.randomUUID();
    const existingRaw = req.cookies.get(guestCookieName(project.id))?.value;
    if (existingRaw) {
      const existing = await verifyGuestToken(existingRaw);
      if (
        existing &&
        existing.projectId === project.id &&
        existing.shareToken === project.share_token
      ) {
        guestId = existing.guestId;
      }
    }

    const jwt = await createGuestToken({
      projectId: project.id,
      shareToken: project.share_token,
      guestId,
      guestName,
    });

    const res = NextResponse.json({
      joined: true,
      actor: { role: "client", name: guestName, guestId },
    });

    res.cookies.set(guestCookieName(project.id), jwt, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });

    return res;
  } catch (err) {
    return handleApiError(err);
  }
}
