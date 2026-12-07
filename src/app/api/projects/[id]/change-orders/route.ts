import { type NextRequest, NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { broadcastReviewEvent } from "@/lib/supabase/broadcast";
import { sanitizeChangeOrderInput } from "@/lib/future/change-orders";
import { assertCanMutateReview, assertCanProposeChangeOrder } from "@/lib/future/revision-policy";
import { handleApiError, requireOwnerProject } from "@/lib/supabase/http";
import { isUuid } from "@/lib/upload/design-upload";
import type {
  ChangeOrderRecord,
  DesignVersionRecord,
  PinCommentRecord,
  PinRecord,
} from "@/lib/domain/types";

export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { id: projectId } = await context.params;
    const check = await requireOwnerProject(projectId);
    if ("response" in check) return check.response;

    assertCanProposeChangeOrder({
      project: check.project,
      actorRole: "owner",
    });

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "Payload JSON tidak valid." }, { status: 400 });
    }

    const input = sanitizeChangeOrderInput(body);
    const admin = createAdminSupabaseClient();
    const actorName = check.owner.studioName || check.owner.email || "Desainer";

    let updatedPin: PinRecord | null = null;
    let targetPinNumber: number | undefined;

    if (input.kind === "out_of_scope_pin" && input.pinId) {
      if (!isUuid(input.pinId)) {
        return NextResponse.json({ error: "ID pin tidak valid." }, { status: 400 });
      }

      const { data: pin } = await admin
        .from("pins")
        .select("*")
        .eq("id", input.pinId)
        .eq("project_id", projectId)
        .maybeSingle();

      if (!pin) {
        return NextResponse.json({ error: "Pin tidak ditemukan." }, { status: 404 });
      }
      if (pin.submitted_at === null) {
        return NextResponse.json(
          { error: "Pin draft belum dikirim klien sehingga belum bisa diajukan biaya tambahan." },
          { status: 409 }
        );
      }

      const { data: frame } = await admin
        .from("design_frames")
        .select("version_id")
        .eq("id", pin.frame_id)
        .single();
      const { data: version } = await admin
        .from("design_versions")
        .select("*")
        .eq("id", frame?.version_id)
        .single();

      assertCanMutateReview({
        project: check.project,
        version: version as DesignVersionRecord,
        actorRole: "owner",
      });

      targetPinNumber = pin.pin_number;

      // Sync pin scope_status automatically when owner proposes an Out of Scope Change Order.
      if (pin.scope_status !== "out_of_scope") {
        const { data: scopedPin, error: scopeErr } = await admin
          .from("pins")
          .update({ scope_status: "out_of_scope" })
          .eq("id", pin.id)
          .select("*")
          .single();
        if (scopeErr) throw scopeErr;

        const { data: comments } = await admin
          .from("pin_comments")
          .select("*")
          .eq("pin_id", pin.id)
          .order("created_at", { ascending: true });

        updatedPin = {
          ...scopedPin,
          comments: (comments ?? []) as PinCommentRecord[],
        } as PinRecord;

        await admin.from("project_activity").insert({
          project_id: projectId,
          actor_name: actorName,
          action_type: "pin_scope_changed",
          metadata: { pinNumber: pin.pin_number, scopeStatus: "out_of_scope" },
        });
        await broadcastReviewEvent(check.project.share_token, "pin_updated", { pin: updatedPin });
      }
    }

    const { data: created, error } = await admin
      .from("change_orders")
      .insert({
        project_id: projectId,
        pin_id: input.pinId,
        kind: input.kind,
        title: input.title,
        amount_idr: input.amountIdr,
        extra_rounds: input.extraRounds,
        status: "proposed",
        proposed_by_name: actorName,
      })
      .select("*")
      .single();

    if (error) throw error;

    const changeOrder: ChangeOrderRecord = {
      ...(created as ChangeOrderRecord),
      amount_idr: Number((created as ChangeOrderRecord).amount_idr) || 0,
      extra_rounds: Number((created as ChangeOrderRecord).extra_rounds) || 0,
    };

    await admin.from("project_activity").insert({
      project_id: projectId,
      actor_name: actorName,
      action_type: "change_order_proposed",
      metadata: {
        changeOrderId: changeOrder.id,
        kind: changeOrder.kind,
        title: changeOrder.title,
        amountIdr: changeOrder.amount_idr,
        extraRounds: changeOrder.extra_rounds,
        ...(targetPinNumber !== undefined ? { pinNumber: targetPinNumber } : {}),
      },
    });

    await broadcastReviewEvent(check.project.share_token, "change_order_updated", {
      changeOrder,
    });

    return NextResponse.json(
      { changeOrder, ...(updatedPin ? { pin: updatedPin } : {}) },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
