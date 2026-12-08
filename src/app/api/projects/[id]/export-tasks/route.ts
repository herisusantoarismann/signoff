import { type NextRequest, NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { getAuthenticatedOwner } from "@/lib/security/actor";
import { decryptIntegrationConfig } from "@/lib/security/token-cipher";
import { handleApiError } from "@/lib/supabase/http";
import { buildTaskExportItems, type TaskExportItem } from "@/lib/export/task-export";
import type {
  DesignFrameRecord,
  PinCommentRecord,
  PinRecord,
  TaskIntegrationProvider,
} from "@/lib/domain/types";

const MAX_EXPORT_BATCH = 20;
const VALID_PROVIDERS = new Set<TaskIntegrationProvider>(["github", "linear", "trello"]);

function buildIssueTitle(item: TaskExportItem): string {
  const snippet = item.firstComment.replace(/\s+/g, " ").trim().slice(0, 72);
  return `[SignOff #${item.pinNumber}] ${snippet || item.frameTitle}`;
}

function buildIssueDescription(item: TaskExportItem, versionLabel: string): string {
  const lines = [
    `**Frame:** ${item.frameTitle} (${versionLabel})`,
    `**Kategori:** ${item.categoryLabel} | **Status:** ${item.statusLabel} | **Scope:** ${item.scopeLabel}`,
  ];
  if (item.timecodeLabel) {
    lines.push(`**Video Timecode:** @ ${item.timecodeLabel}`);
  }
  lines.push("", `> ${item.firstComment}`, "", `**Buka langsung di SignOff:** ${item.deepLinkUrl}`);
  if (item.sourceUrl) {
    lines.push(`**Halaman asal:** ${item.sourceUrl}`);
  }
  if (item.consoleErrors.length > 0) {
    lines.push(
      "",
      "**Console Errors:**",
      ...item.consoleErrors.slice(0, 5).map((e) => `- \`${e}\``)
    );
  }
  return lines.join("\n");
}

async function pushToProvider(
  provider: TaskIntegrationProvider,
  config: Record<string, string>,
  item: TaskExportItem,
  versionLabel: string
): Promise<{ id: string; url: string }> {
  const title = buildIssueTitle(item);
  const body = buildIssueDescription(item, versionLabel);

  if (provider === "github") {
    const res = await fetch(
      `https://api.github.com/repos/${encodeURIComponent(config.owner)}/${encodeURIComponent(config.repo)}/issues`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.token}`,
          Accept: "application/vnd.github+json",
          "Content-Type": "application/json",
          "User-Agent": "SignOff-TaskExport",
        },
        body: JSON.stringify({ title, body }),
      }
    );
    const data = (await res.json().catch(() => ({}))) as {
      number?: number;
      html_url?: string;
      message?: string;
    };
    if (!res.ok) {
      throw new Error(data.message || `GitHub gagal (${res.status}).`);
    }
    return {
      id: String(data.number ?? item.pinNumber),
      url: data.html_url || "",
    };
  }

  if (provider === "linear") {
    const res = await fetch("https://api.linear.app/graphql", {
      method: "POST",
      headers: {
        Authorization: config.apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        query: `mutation CreateSignOffIssue($input: IssueCreateInput!) {
          issueCreate(input: $input) {
            success
            issue { id identifier url }
          }
        }`,
        variables: {
          input: {
            teamId: config.teamId,
            title,
            description: body,
          },
        },
      }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      data?: { issueCreate?: { success?: boolean; issue?: { identifier?: string; url?: string } } };
      errors?: { message?: string }[];
    };
    const created = data.data?.issueCreate;
    if (!res.ok || !created?.success || !created.issue) {
      throw new Error(data.errors?.[0]?.message || `Linear gagal (${res.status}).`);
    }
    return {
      id: created.issue.identifier || String(item.pinNumber),
      url: created.issue.url || "",
    };
  }

  const res = await fetch("https://api.trello.com/1/cards", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      key: config.apiKey,
      token: config.token,
      idList: config.listId,
      name: title,
      desc: body,
    }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    id?: string;
    shortUrl?: string;
    message?: string;
  };
  if (!res.ok || !data.id) {
    throw new Error(data.message || `Trello gagal (${res.status}).`);
  }
  return {
    id: data.id,
    url: data.shortUrl || "",
  };
}

export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const owner = await getAuthenticatedOwner();
    if (!owner) {
      return NextResponse.json({ error: "Kamu belum login." }, { status: 401 });
    }

    const { id: projectId } = await context.params;
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "Payload JSON tidak valid." }, { status: 400 });
    }

    const provider =
      typeof body.provider === "string"
        ? (body.provider.trim().toLowerCase() as TaskIntegrationProvider)
        : null;
    if (!provider || !VALID_PROVIDERS.has(provider)) {
      return NextResponse.json({ error: "Provider export tidak valid." }, { status: 400 });
    }

    const admin = createAdminSupabaseClient();
    const { data: project } = await admin
      .from("projects")
      .select("id, share_token, owner_id")
      .eq("id", projectId)
      .eq("owner_id", owner.id)
      .maybeSingle();

    if (!project) {
      return NextResponse.json({ error: "Proyek tidak ditemukan." }, { status: 404 });
    }

    const { data: integration } = await admin
      .from("owner_integrations")
      .select("encrypted_config")
      .eq("owner_id", owner.id)
      .eq("provider", provider)
      .maybeSingle();

    if (!integration?.encrypted_config) {
      return NextResponse.json(
        { error: `Integrasi ${provider} belum terhubung. Atur dulu di halaman Pengaturan.` },
        { status: 400 }
      );
    }

    const config = decryptIntegrationConfig<Record<string, string>>(integration.encrypted_config);

    let versionId = typeof body.versionId === "string" ? body.versionId : "";
    let versionLabel = "v1";
    if (versionId) {
      const { data: ver } = await admin
        .from("design_versions")
        .select("id, label")
        .eq("id", versionId)
        .eq("project_id", projectId)
        .maybeSingle();
      if (!ver) {
        return NextResponse.json({ error: "Versi tidak ditemukan." }, { status: 404 });
      }
      versionLabel = ver.label;
    } else {
      const { data: latest } = await admin
        .from("design_versions")
        .select("id, label")
        .eq("project_id", projectId)
        .order("version_number", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (!latest) {
        return NextResponse.json(
          { error: "Belum ada versi desain di proyek ini." },
          { status: 400 }
        );
      }
      versionId = latest.id;
      versionLabel = latest.label;
    }

    const { data: framesData } = await admin
      .from("design_frames")
      .select("*")
      .eq("version_id", versionId);
    const frames = (framesData ?? []) as DesignFrameRecord[];
    const frameIds = frames.map((f) => f.id);
    if (frameIds.length === 0) {
      return NextResponse.json({ error: "Tidak ada frame pada versi ini." }, { status: 400 });
    }

    const { data: pinsData } = await admin
      .from("pins")
      .select("*")
      .in("frame_id", frameIds)
      .not("submitted_at", "is", null)
      .order("pin_number", { ascending: true });

    let pins = (pinsData ?? []) as PinRecord[];
    const requestedPinIds = Array.isArray(body.pinIds)
      ? new Set(body.pinIds.filter((x: unknown): x is string => typeof x === "string"))
      : null;
    if (requestedPinIds && requestedPinIds.size > 0) {
      pins = pins.filter((p) => requestedPinIds.has(p.id));
    }
    pins = pins.slice(0, MAX_EXPORT_BATCH);

    if (pins.length === 0) {
      return NextResponse.json(
        { error: "Tidak ada pin feedback terkirim untuk di-export." },
        { status: 400 }
      );
    }

    const { data: commentsData } = await admin
      .from("pin_comments")
      .select("*")
      .in(
        "pin_id",
        pins.map((p) => p.id)
      )
      .is("deleted_at", null)
      .order("created_at", { ascending: true });

    const commentsByPin = new Map<string, PinCommentRecord[]>();
    for (const c of (commentsData ?? []) as PinCommentRecord[]) {
      const list = commentsByPin.get(c.pin_id) ?? [];
      list.push(c);
      commentsByPin.set(c.pin_id, list);
    }

    const hydratedPins = pins.map((p) => ({
      ...p,
      comments: commentsByPin.get(p.id) ?? [],
    }));

    const appOrigin = process.env.NEXT_PUBLIC_SITE_URL?.trim() || new URL(req.url).origin || "";
    const items = buildTaskExportItems({
      reviewPath: `/r/${project.share_token}`,
      appOrigin,
      frames,
      pins: hydratedPins,
    });

    const created: { pinNumber: number; externalId: string; url: string }[] = [];
    for (const item of items) {
      const res = await pushToProvider(provider, config, item, versionLabel);
      created.push({ pinNumber: item.pinNumber, externalId: res.id, url: res.url });
    }

    await admin.from("project_activity").insert({
      project_id: projectId,
      actor_name: owner.studioName || owner.email,
      action_type: "tasks_exported",
      metadata: { provider, count: created.length },
    });

    return NextResponse.json({
      provider,
      exportedCount: created.length,
      created,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
