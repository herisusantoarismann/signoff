import { type NextRequest, NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { broadcastReviewEvent } from "@/lib/supabase/broadcast";
import { applyAcceptedChangeOrderToContract } from "@/lib/future/change-orders";
import { assertCanRespondChangeOrder } from "@/lib/future/revision-policy";
import { handleApiError } from "@/lib/supabase/http";
import { requireReviewContext } from "@/lib/supabase/review-http";
import { isUuid } from "@/lib/upload/design-upload";
import type { ChangeOrderRecord } from "@/lib/domain/types";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ token: string; changeOrderId: string }> }
) {
  try {
    const { token, changeOrderId } = await context.params;
    const ctx = await requireReviewContext(token);
    if ("response" in ctx) return ctx.response;

    if (!isUuid(changeOrderId)) {
      return NextResponse.json({ error: "ID change order tidak valid." }, { status: 400 });
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "Payload JSON tidak valid." }, { status: 400 });
    }

    const decision = body.decision;
    if (decision !== "accepted" && decision !== "declined") {
      return NextResponse.json(
        { error: "Keputusan harus 'accepted' atau 'declined'." },
        { status: 400 }
      );
    }

    const admin = createAdminSupabaseClient();
    const { data: existing } = await admin
      .from("change_orders")
      .select("*")
      .eq("id", changeOrderId)
      .eq("project_id", ctx.project.id)
      .maybeSingle();

    if (!existing) {
      return NextResponse.json({ error: "Change order tidak ditemukan." }, { status: 404 });
    }

    assertCanRespondChangeOrder({
      project: ctx.project,
      order: existing as ChangeOrderRecord,
      actorRole: ctx.actor.role,
    });

    const now = new Date().toISOString();
    const decisionFields =
      decision === "accepted"
        ? { status: "accepted", accepted_by_name: ctx.actor.name, accepted_at: now }
        : { status: "declined", accepted_by_name: ctx.actor.name, declined_at: now };

    const { data: updatedRow, error: updErr } = await admin
      .from("change_orders")
      .update(decisionFields)
      .eq("id", changeOrderId)
      .eq("project_id", ctx.project.id)
      .eq("status", "proposed")
      .select("*")
      .maybeSingle();

    if (updErr) throw updErr;
    if (!updatedRow) {
      return NextResponse.json(
        {
          error: "Pengajuan biaya tambahan ini sudah diputuskan sebelumnya.",
          code: "CHANGE_ORDER_ALREADY_DECIDED",
        },
        { status: 409 }
      );
    }

    const changeOrder: ChangeOrderRecord = {
      ...(updatedRow as ChangeOrderRecord),
      amount_idr: Number((updatedRow as ChangeOrderRecord).amount_idr) || 0,
      extra_rounds: Number((updatedRow as ChangeOrderRecord).extra_rounds) || 0,
    };

    let nextContractConfig = ctx.project.contract_config ?? null;

    if (decision === "accepted") {
      const { data: latestVersion } = await admin
        .from("design_versions")
        .select("round_number")
        .eq("project_id", ctx.project.id)
        .order("version_number", { ascending: false })
        .limit(1)
        .maybeSingle();

      const usedRounds = Math.max(0, Number(latestVersion?.round_number) || 0);
      nextContractConfig = applyAcceptedChangeOrderToContract(
        ctx.project.contract_config,
        changeOrder,
        usedRounds
      );

      const { error: projErr } = await admin
        .from("projects")
        .update({ contract_config: nextContractConfig })
        .eq("id", ctx.project.id);
      if (projErr) throw projErr;
    }

    await admin.from("project_activity").insert({
      project_id: ctx.project.id,
      actor_name: ctx.actor.name,
      action_type: decision === "accepted" ? "change_order_accepted" : "change_order_declined",
      metadata: {
        changeOrderId: changeOrder.id,
        kind: changeOrder.kind,
        title: changeOrder.title,
        amountIdr: changeOrder.amount_idr,
        extraRounds: changeOrder.extra_rounds,
      },
    });

    await broadcastReviewEvent(ctx.project.share_token, "change_order_updated", {
      changeOrder,
    });

    return NextResponse.json({
      changeOrder,
      contract_config: nextContractConfig,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
