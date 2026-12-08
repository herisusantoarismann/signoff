import { type NextRequest, NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { getAuthenticatedOwner } from "@/lib/security/actor";
import { encryptIntegrationConfig } from "@/lib/security/token-cipher";
import { handleApiError } from "@/lib/supabase/http";
import type { TaskIntegrationProvider } from "@/lib/domain/types";

const VALID_PROVIDERS = new Set<TaskIntegrationProvider>(["github", "linear", "trello"]);

function parseProvider(value: unknown): TaskIntegrationProvider | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().toLowerCase() as TaskIntegrationProvider;
  return VALID_PROVIDERS.has(trimmed) ? trimmed : null;
}

function cleanField(value: unknown, maxLen = 300): string {
  return typeof value === "string" ? value.trim().slice(0, maxLen) : "";
}

export async function GET() {
  try {
    const owner = await getAuthenticatedOwner();
    if (!owner) {
      return NextResponse.json({ error: "Kamu belum login." }, { status: 401 });
    }

    const admin = createAdminSupabaseClient();
    const { data, error } = await admin
      .from("owner_integrations")
      .select("provider, target_label, updated_at")
      .eq("owner_id", owner.id)
      .order("provider", { ascending: true });

    if (error) throw error;
    return NextResponse.json({ integrations: data ?? [] });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PUT(req: NextRequest) {
  try {
    const owner = await getAuthenticatedOwner();
    if (!owner) {
      return NextResponse.json({ error: "Kamu belum login." }, { status: 401 });
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "Payload JSON tidak valid." }, { status: 400 });
    }

    const provider = parseProvider(body.provider);
    if (!provider) {
      return NextResponse.json(
        { error: "Provider harus salah satu dari github, linear, atau trello." },
        { status: 400 }
      );
    }

    const rawConfig =
      body.config && typeof body.config === "object" && !Array.isArray(body.config)
        ? (body.config as Record<string, unknown>)
        : {};

    let validatedConfig: Record<string, string>;
    let targetLabel: string;

    if (provider === "github") {
      const token = cleanField(rawConfig.token, 400);
      const repoOwner = cleanField(rawConfig.owner, 120);
      const repo = cleanField(rawConfig.repo, 120);
      if (!token || !repoOwner || !repo) {
        return NextResponse.json(
          { error: "Token GitHub, owner, dan nama repo wajib diisi." },
          { status: 400 }
        );
      }
      validatedConfig = { token, owner: repoOwner, repo };
      targetLabel = `${repoOwner}/${repo}`;
    } else if (provider === "linear") {
      const apiKey = cleanField(rawConfig.apiKey, 400);
      const teamId = cleanField(rawConfig.teamId, 120);
      if (!apiKey || !teamId) {
        return NextResponse.json(
          { error: "API key Linear dan Team ID wajib diisi." },
          { status: 400 }
        );
      }
      validatedConfig = { apiKey, teamId };
      targetLabel = cleanField(body.targetLabel, 120) || `Team ${teamId}`;
    } else {
      const apiKey = cleanField(rawConfig.apiKey, 400);
      const token = cleanField(rawConfig.token, 400);
      const listId = cleanField(rawConfig.listId, 120);
      if (!apiKey || !token || !listId) {
        return NextResponse.json(
          { error: "API key, token, dan List ID Trello wajib diisi." },
          { status: 400 }
        );
      }
      validatedConfig = { apiKey, token, listId };
      targetLabel = cleanField(body.targetLabel, 120) || `List ${listId}`;
    }

    const encryptedConfig = encryptIntegrationConfig(validatedConfig);
    const admin = createAdminSupabaseClient();
    const { data, error } = await admin
      .from("owner_integrations")
      .upsert(
        {
          owner_id: owner.id,
          provider,
          encrypted_config: encryptedConfig,
          target_label: targetLabel,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "owner_id,provider" }
      )
      .select("provider, target_label, updated_at")
      .single();

    if (error) throw error;
    return NextResponse.json({ integration: data });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const owner = await getAuthenticatedOwner();
    if (!owner) {
      return NextResponse.json({ error: "Kamu belum login." }, { status: 401 });
    }

    const provider = parseProvider(new URL(req.url).searchParams.get("provider"));
    if (!provider) {
      return NextResponse.json({ error: "Parameter provider tidak valid." }, { status: 400 });
    }

    const admin = createAdminSupabaseClient();
    const { error } = await admin
      .from("owner_integrations")
      .delete()
      .eq("owner_id", owner.id)
      .eq("provider", provider);

    if (error) throw error;
    return NextResponse.json({ disconnected: provider });
  } catch (err) {
    return handleApiError(err);
  }
}
