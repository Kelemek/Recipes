import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isPublicPath, safeNextPath } from "@/domain/auth";
import { requireSupabaseEnv } from "@/domain/env";
import { authCookiesToRenew, cookieIsSecure, sessionCookieOptions } from "@/domain/session-cookie";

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

function applyCookie(response: NextResponse, cookie: StoredCookie) {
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

export async function proxy(request: NextRequest) {
  const { url, key } = requireSupabaseEnv();
  const stored: StoredCookie[] = [];
  const headerBag: Record<string, string> = {};

  const secure = cookieIsSecure(request.nextUrl.protocol);
  const supabase = createServerClient(url, key, {
    cookieOptions: sessionCookieOptions(secure),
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

  const { data, error } = await supabase.auth.getClaims();
  const signedIn = error === null && data !== null && typeof data.claims.sub === "string" && data.claims.sub !== "";
  if (signedIn) {
    const options = sessionCookieOptions(secure);
    for (const cookie of authCookiesToRenew(
      request.cookies.getAll(),
      stored.map((item) => item.name),
    )) {
      stored.push({ name: cookie.name, value: cookie.value, options });
    }
  }

  if (!signedIn && !isPublicPath(request.nextUrl.pathname)) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.search = "";
    loginUrl.searchParams.set("next", safeNextPath(`${request.nextUrl.pathname}${request.nextUrl.search}`));
    return finish(NextResponse.redirect(loginUrl), stored, headerBag);
  }

  return finish(NextResponse.next({ request }), stored, headerBag);
}

function finish(response: NextResponse, stored: StoredCookie[], headerBag: Record<string, string>) {
  for (const cookie of stored) applyCookie(response, cookie);
  for (const [name, value] of Object.entries(headerBag)) {
    response.headers.set(name, value);
  }
  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|apple-icon|icon|manifest\\.webmanifest|photos|icons/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
