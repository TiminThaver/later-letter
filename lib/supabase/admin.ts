import "server-only";
import { createClient } from "@supabase/supabase-js";
import { requireServerConfig } from "@/lib/config";

export function createAdminClient() {
  const env = requireServerConfig();
  return createClient(env.supabaseUrl, env.supabaseSecretKey, {
    auth: { autoRefreshToken: false, persistSession: false }
  });
}
