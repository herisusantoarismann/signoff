// @vitest-environment node
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const MIGRATIONS_DIR = path.resolve(process.cwd(), "supabase/migrations");

describe("Supabase Migration & RLS 002 Invariants", () => {
  const m001 = fs.readFileSync(path.join(MIGRATIONS_DIR, "001_initial_schema.sql"), "utf8");
  const m002 = fs.readFileSync(path.join(MIGRATIONS_DIR, "002_owner_read_only_rls.sql"), "utf8");

  it("drops all legacy FOR ALL owner policies across all 7 tables and storage.objects in 002", () => {
    const legacyPolicies = [
      "profiles_owner_all",
      "projects_owner_all",
      "design_versions_owner_all",
      "design_frames_owner_all",
      "pins_owner_all",
      "pin_comments_owner_all",
      "project_activity_owner_all",
      "design_assets_owner_all",
    ];
    for (const policy of legacyPolicies) {
      expect(m002).toContain(`DROP POLICY IF EXISTS "${policy}"`);
    }
  });

  it("enforces strictly FOR SELECT TO authenticated read-only owner policies in 002", () => {
    const selectPolicies = [
      "profiles_owner_select",
      "projects_owner_select",
      "design_versions_owner_select",
      "design_frames_owner_select",
      "pins_owner_select",
      "pin_comments_owner_select",
      "project_activity_owner_select",
      "design_assets_owner_select",
    ];
    for (const policy of selectPolicies) {
      expect(m002).toContain(`CREATE POLICY "${policy}"`);
    }

    // Remove SQL comments before checking statements for prohibited write clauses
    const withoutComments = m002.replace(/--.*$/gm, "");
    expect(withoutComments).not.toMatch(/CREATE POLICY[\s\S]*?\bFOR ALL\b/i);
    expect(withoutComments).not.toMatch(/CREATE POLICY[\s\S]*?\bFOR INSERT\b/i);
    expect(withoutComments).not.toMatch(/CREATE POLICY[\s\S]*?\bFOR UPDATE\b/i);
    expect(withoutComments).not.toMatch(/CREATE POLICY[\s\S]*?\bFOR DELETE\b/i);
    expect(withoutComments).not.toMatch(/\bTO\s+(anon|public)\b/i);
  });

  it("preserves atomic create_pin(...) RPC and avoids anon table write policies in 001", () => {
    expect(m001).toMatch(/CREATE OR REPLACE FUNCTION public\.create_pin\(/i);
    const m001NoComments = m001.replace(/--.*$/gm, "");
    expect(m001NoComments).not.toMatch(
      /CREATE POLICY[\s\S]*?\bTO\s+(anon|public)\b[\s\S]*?\bFOR\s+(ALL|INSERT|UPDATE|DELETE)\b/i
    );
  });

  it("enforces owner SELECT-only RLS and zero anon write policies on 003 and 004 migrations", () => {
    const m003 = fs.readFileSync(path.join(MIGRATIONS_DIR, "003_change_orders.sql"), "utf8");
    const m004 = fs.readFileSync(
      path.join(MIGRATIONS_DIR, "004_collab_fix_and_locale.sql"),
      "utf8"
    );

    expect(m003).toContain("ALTER TABLE public.change_orders ENABLE ROW LEVEL SECURITY");
    expect(m003).toContain('CREATE POLICY "change_orders_owner_select"');
    expect(m004).toContain("ALTER TABLE public.pin_votes ENABLE ROW LEVEL SECURITY");
    expect(m004).toContain('CREATE POLICY "pin_votes_owner_select"');
    expect(m004).toContain("security_invoker = true");

    for (const sql of [m003, m004]) {
      const withoutComments = sql.replace(/--.*$/gm, "");
      expect(withoutComments).not.toMatch(/CREATE POLICY[\s\S]*?\bFOR ALL\b/i);
      expect(withoutComments).not.toMatch(/CREATE POLICY[\s\S]*?\bFOR INSERT\b/i);
      expect(withoutComments).not.toMatch(/CREATE POLICY[\s\S]*?\bFOR UPDATE\b/i);
      expect(withoutComments).not.toMatch(/CREATE POLICY[\s\S]*?\bFOR DELETE\b/i);
      expect(withoutComments).not.toMatch(/\bTO\s+(anon|public)\b/i);
    }
  });

  it("enforces owner SELECT-only RLS and zero anon/public write policies on 005 migration", () => {
    const m005 = fs.readFileSync(path.join(MIGRATIONS_DIR, "005_workflow_and_media.sql"), "utf8");
    const tables = [
      "concept_votes",
      "owner_api_tokens",
      "push_subscriptions",
      "project_notification_subscribers",
      "notification_jobs",
      "owner_integrations",
    ];
    for (const t of tables) {
      expect(m005).toContain(`ALTER TABLE public.${t} ENABLE ROW LEVEL SECURITY`);
      expect(m005).toContain(`CREATE POLICY "${t}_owner_select"`);
    }
    const withoutComments = m005.replace(/--.*$/gm, "");
    const policyStatements = withoutComments
      .split(";")
      .filter((stmt) => /\bCREATE POLICY\b/i.test(stmt));
    expect(policyStatements).toHaveLength(tables.length);
    for (const stmt of policyStatements) {
      expect(stmt).toMatch(/\bFOR SELECT\b/i);
      expect(stmt).toMatch(/\bTO authenticated\b/i);
      expect(stmt).not.toMatch(/\bFOR\s+(ALL|INSERT|UPDATE|DELETE)\b/i);
      expect(stmt).not.toMatch(/\bTO\s+(anon|public)\b/i);
    }
  });

  it("enforces owner SELECT-only RLS and zero anon/public write policies on 006 migration", () => {
    const m006 = fs.readFileSync(
      path.join(MIGRATIONS_DIR, "006_agency_scale_and_payments.sql"),
      "utf8"
    );
    const tables = ["team_members", "clients", "owner_payment_configs", "payment_invoices"];
    for (const t of tables) {
      expect(m006).toContain(`ALTER TABLE public.${t} ENABLE ROW LEVEL SECURITY`);
      expect(m006).toContain(`CREATE POLICY "${t}_owner_select"`);
    }
    const withoutComments = m006.replace(/--.*$/gm, "");
    const policyStatements = withoutComments
      .split(";")
      .filter((stmt) => /\bCREATE POLICY\b/i.test(stmt));
    expect(policyStatements).toHaveLength(tables.length);
    for (const stmt of policyStatements) {
      expect(stmt).toMatch(/\bFOR SELECT\b/i);
      expect(stmt).toMatch(/\bTO authenticated\b/i);
      expect(stmt).not.toMatch(/\bFOR\s+(ALL|INSERT|UPDATE|DELETE)\b/i);
      expect(stmt).not.toMatch(/\bTO\s+(anon|public)\b/i);
    }
  });
});
