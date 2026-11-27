import "server-only";
import { createClient } from "@supabase/supabase-js";
import { getSupabaseUrl, isSupabaseAdminConfigured } from "./config";

export function createAdminSupabaseClient() {
  if (!isSupabaseAdminConfigured()) {
    throw new Error("Supabase server credentials are not configured.");
  }
  return createClient(
    getSupabaseUrl(),
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    }
  );
}
