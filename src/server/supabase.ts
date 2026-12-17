import { createServerClient } from "@supabase/ssr";
import { cookies, headers } from "next/headers";
import { requireSupabaseEnv } from "@/domain/env";
import { cookieIsSecure, sessionCookieOptions } from "@/domain/session-cookie";

export async function createClient() {
  const cookieStore = await cookies();
  const headerStore = await headers();
  const { url, key } = requireSupabaseEnv();
  return createServerClient(url, key, {
    cookieOptions: sessionCookieOptions(cookieIsSecure(headerStore.get("x-forwarded-proto"))),
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet, headers) {
        try {
          for (const cookie of cookiesToSet) {
            cookieStore.set(cookie.name, cookie.value, cookie.options);
          }
        } catch (error) {
          if (!isReadOnlyCookieError(error)) throw error;
        }
        void headers;
      },
    },
  });
}

function isReadOnlyCookieError(error: unknown): boolean {
  return error instanceof Error && error.message.includes("Cookies can only be modified");
}
