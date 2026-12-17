export const SESSION_COOKIE_MAX_AGE_SECONDS = 400 * 24 * 60 * 60;

export function cookieIsSecure(protocol: string | null | undefined): boolean {
  const first = protocol?.split(",")[0]?.trim().toLowerCase().replace(/:$/, "") ?? "";
  return first === "https";
}

export function sessionCookieOptions(secure: boolean): {
  path: "/";
  sameSite: "lax";
  httpOnly: true;
  secure: boolean;
  maxAge: number;
} {
  return {
    path: "/",
    sameSite: "lax",
    httpOnly: true,
    secure,
    maxAge: SESSION_COOKIE_MAX_AGE_SECONDS,
  };
}

export function isAuthSessionCookie(name: string): boolean {
  return /^sb-.+-auth-token(?:\.\d+)?$/.test(name);
}

export function authCookiesToRenew(
  incoming: { name: string; value: string }[],
  alreadyWritten: readonly string[],
): { name: string; value: string }[] {
  const written = new Set(alreadyWritten);
  return incoming.filter(
    (cookie) => cookie.value !== "" && isAuthSessionCookie(cookie.name) && !written.has(cookie.name),
  );
}
