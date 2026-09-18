import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { requireServerConfig } from "@/lib/config";

export async function createUserClient() {
  const cookieStore = await cookies();
  const env = requireServerConfig();
  return createServerClient(env.supabaseUrl, env.supabasePublishableKey, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (items) => {
        try {
          items.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // A Server Component cannot write cookies. The auth callback refreshes them.
        }
      }
    }
  });
}
