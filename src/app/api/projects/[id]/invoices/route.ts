import { type NextRequest, NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { broadcastReviewEvent } from "@/lib/supabase/broadcast";
import { enqueueOrDispatchNotification } from "@/lib/notifications/dispatch";
import { formatIdr } from "@/lib/future/contract-quota";
import { handleApiError, requireOwnerProject } from "@/lib/supabase/http";

export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { id: projectId } = await context.params;
    const check = await requireOwnerProject(projectId);
    if ("response" in check) return check.response;

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "Payload JSON tidak valid." }, { status: 400 });
    }

    const title = typeof body.title === "string" ? body.title.trim().slice(0, 160) : "";
    const amountIdr = Math.round(Number(body.amountIdr));
    if (!title || !Number.isFinite(amountIdr) || amountIdr <= 0) {
      return NextResponse.json(
        { error: "Judul tagihan dan nominal (> 0) wajib diisi." },
        { status: 400 }
      );
    }

    const changeOrderId =
      typeof body.changeOrderId === "string" && body.changeOrderId.trim()
        ? body.changeOrderId.trim()
        : null;

    const admin = createAdminSupabaseClient();
    const { data: invoice, error } = await admin
      .from("payment_invoices")
      .insert({
        project_id: projectId,
        owner_id: check.owner.id,
        change_order_id: changeOrderId,
        title,
        amount_idr: amountIdr,
        status: "unpaid",
      })
      .select("*")
      .single();

    if (error) throw error;

    await admin.from("project_activity").insert({
      project_id: projectId,
      actor_name: check.owner.studioName || check.owner.email || "Desainer",
      action_type: "invoice_created",
      metadata: { title, amountIdr },
    });

    await broadcastReviewEvent(check.project.share_token, "invoice_updated", { invoice });

    void enqueueOrDispatchNotification({
      projectId,
      recipientKind: "client",
      eventType: "invoice_created",
      title: `Tagihan baru: ${title}`,
      body: `Nominal ${formatIdr(amountIdr)} siap dibayar melalui ruang review.`,
      targetPath: `/r/${check.project.share_token}`,
    }).catch(() => undefined);

    return NextResponse.json({ invoice }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
