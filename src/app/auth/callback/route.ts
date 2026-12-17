import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { safeNextPath } from "@/domain/auth";
import { requireSupabaseEnv } from "@/domain/env";
import { cookieIsSecure, sessionCookieOptions } from "@/domain/session-cookie";

type StoredCookie = {
  name: string;
  value: string;
  options: {
    domain?: string;
    expires?: Date;
    httpOnly?: boolean;
    maxAge?: number;
    path?: string;
    sameSite?: boolean | "lax" | "strict" | "none";
    secure?: boolean;
    partitioned?: boolean;
    priority?: "low" | "medium" | "high";
  };
};

export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const code = url.searchParams.get("code");
  const destination = safeNextPath(url.searchParams.get("next"));
  const stored: StoredCookie[] = [];
  const headerBag: Record<string, string> = {};
  const { url: supabaseUrl, key } = requireSupabaseEnv();
  const supabase = createServerClient(supabaseUrl, key, {
    cookieOptions: sessionCookieOptions(cookieIsSecure(url.protocol)),
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        for (const cookie of cookiesToSet) {
          request.cookies.set(cookie.name, cookie.value);
          const next = { name: cookie.name, value: cookie.value, options: cookie.options };
          const index = stored.findIndex((item) => item.name === cookie.name);
          if (index >= 0) stored[index] = next;
          else stored.push(next);
        }
        Object.assign(headerBag, headers);
      },
    },
  });

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return finish(NextResponse.redirect(new URL(destination, url.origin)), stored, headerBag);
    }
  }

  const login = new URL("/login", url.origin);
  login.searchParams.set("error", "link");
  return finish(NextResponse.redirect(login), stored, headerBag);
}

function finish(response: NextResponse, stored: StoredCookie[], headerBag: Record<string, string>) {
  for (const cookie of stored) {
    const sameSite = cookie.options.sameSite;
    const normalized =
      sameSite === true || sameSite === false || sameSite === "lax" || sameSite === "strict" || sameSite === "none"
        ? sameSite
        : undefined;
    response.cookies.set(cookie.name, cookie.value, {
      domain: cookie.options.domain,
      expires: cookie.options.expires,
      httpOnly: cookie.options.httpOnly,
      maxAge: cookie.options.maxAge,
      path: cookie.options.path,
      sameSite: normalized,
      secure: cookie.options.secure,
      partitioned: cookie.options.partitioned,
      priority: cookie.options.priority,
    });
  }
  for (const [name, value] of Object.entries(headerBag)) {
    response.headers.set(name, value);
  }
  return response;
}
