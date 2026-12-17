import { createBrowserClient } from "@supabase/ssr";
import { requireSupabaseEnv } from "@/domain/env";

export function createBrowserSupabase() {
  const { url, key } = requireSupabaseEnv();
  return createBrowserClient(url, key, {
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      persistSession: true,
    },
  });
}
