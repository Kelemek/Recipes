import { createClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";

const SESSION_COOKIE_MAX_AGE_SECONDS = 400 * 24 * 60 * 60;

export function e2eLoginAllowed(env = process.env) {
  return env.NODE_ENV !== "production";
}

export function readE2eCredentials(env = process.env) {
  const email = env.E2E_TEST_EMAIL?.trim() ?? "";
  const password = env.E2E_TEST_PASSWORD ?? "";
  const url = env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "";
  const publishable = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ?? "";
  const anon = env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? "";
  const key = publishable !== "" ? publishable : anon;
  if (email === "" || password === "" || url === "" || key === "") {
    throw new Error("E2E login needs E2E_TEST_EMAIL, E2E_TEST_PASSWORD, and Supabase public env.");
  }
  return { email, password, url, key };
}

export async function kitchenSessionCookies(env = process.env) {
  if (!e2eLoginAllowed(env)) {
    throw new Error("E2E password login is disabled in production.");
  }
  const { email, password, url, key } = readE2eCredentials(env);
  const auth = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data, error } = await auth.auth.signInWithPassword({ email, password });
  if (error || !data.session) {
    throw new Error("E2E password sign-in failed.");
  }

  const stored = [];
  const supabase = createServerClient(url, key, {
    cookieOptions: {
      path: "/",
      sameSite: "lax",
      httpOnly: true,
      secure: false,
      maxAge: SESSION_COOKIE_MAX_AGE_SECONDS,
    },
    cookies: {
      getAll() {
        return stored.map(({ name, value }) => ({ name, value }));
      },
      setAll(cookiesToSet) {
        for (const cookie of cookiesToSet) {
          const index = stored.findIndex((item) => item.name === cookie.name);
          if (index >= 0) stored[index] = cookie;
          else stored.push(cookie);
        }
      },
    },
  });
  const { error: sessionError } = await supabase.auth.setSession({
    access_token: data.session.access_token,
    refresh_token: data.session.refresh_token,
  });
  if (sessionError) {
    throw new Error("E2E session cookie write failed.");
  }
  return stored.map((cookie) => ({
    name: cookie.name,
    value: cookie.value,
    path: cookie.options?.path ?? "/",
    httpOnly: cookie.options?.httpOnly ?? true,
    secure: cookie.options?.secure ?? false,
    sameSite: cookie.options?.sameSite ?? "lax",
  }));
}
