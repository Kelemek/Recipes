"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { safeNextPath } from "@/domain/auth";
import { createBrowserSupabase } from "@/lib/browser";

export function LoginForm({ next, linkError }: { next: string; linkError: boolean }) {
  const router = useRouter();
  const destination = safeNextPath(next);
  const [passwordMessage, setPasswordMessage] = useState<string | null>(linkError ? "That sign-in link did not work. Request a new one." : null);
  const [magicMessage, setMagicMessage] = useState<string | null>(null);
  const [resetMessage, setResetMessage] = useState<string | null>(null);
  const [pending, setPending] = useState<"password" | "magic" | "reset" | null>(null);

  return (
    <div className="mx-auto grid w-full max-w-md gap-8">
      <div>
        <h1 className="text-4xl">Sign in</h1>
        <p className="mt-2">This kitchen is invite-only. Use the email address from your invitation.</p>
      </div>
      <form
        className="grid gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          const email = stringValue(form, "email");
          const password = stringValue(form, "password");
          setPending("password");
          setPasswordMessage(null);
          void createBrowserSupabase()
            .auth.signInWithPassword({ email, password })
            .then(({ error }) => {
              if (error) {
                setPasswordMessage(error.message);
                setPending(null);
                return;
              }
              router.push(destination);
              router.refresh();
            });
        }}
      >
        <h2 className="text-2xl">Password</h2>
        <div>
          <label htmlFor="password-email">Email</label>
          <input id="password-email" name="email" type="email" autoComplete="username" required />
        </div>
        <div>
          <label htmlFor="password">Password</label>
          <input id="password" name="password" type="password" autoComplete="current-password" required />
        </div>
        {passwordMessage ? <p role="status">{passwordMessage}</p> : null}
        <button type="submit" className="rounded-md bg-tomato px-4 py-2 text-paper" disabled={pending !== null}>
          {pending === "password" ? "Signing in" : "Sign in"}
        </button>
      </form>
      <form
        className="grid gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          const email = stringValue(new FormData(event.currentTarget), "email");
          setPending("magic");
          setMagicMessage(null);
          const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(destination)}`;
          void createBrowserSupabase()
            .auth.signInWithOtp({
              email,
              options: { emailRedirectTo: redirectTo, shouldCreateUser: false },
            })
            .then(({ error }) => {
              setMagicMessage(error ? error.message : "Check your email for a sign-in link.");
              setPending(null);
            });
        }}
      >
        <h2 className="text-2xl">Magic link</h2>
        <div>
          <label htmlFor="magic-email">Email</label>
          <input id="magic-email" name="email" type="email" autoComplete="username" required />
        </div>
        {magicMessage ? <p role="status">{magicMessage}</p> : null}
        <button type="submit" className="rounded-md border border-ink/20 px-4 py-2" disabled={pending !== null}>
          {pending === "magic" ? "Sending" : "Email me a link"}
        </button>
      </form>
      <form
        className="grid gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          const email = stringValue(new FormData(event.currentTarget), "email");
          setPending("reset");
          setResetMessage(null);
          const redirectTo = `${window.location.origin}/auth/callback?flow=recovery`;
          void createBrowserSupabase()
            .auth.resetPasswordForEmail(email, { redirectTo })
            .then(({ error }) => {
              setResetMessage(error ? error.message : "Check your email for a reset link.");
              setPending(null);
            });
        }}
      >
        <h2 className="text-2xl">Reset password</h2>
        <div>
          <label htmlFor="reset-email">Email</label>
          <input id="reset-email" name="email" type="email" autoComplete="username" required />
        </div>
        {resetMessage ? <p role="status">{resetMessage}</p> : null}
        <button type="submit" className="rounded-md border border-ink/20 px-4 py-2" disabled={pending !== null}>
          {pending === "reset" ? "Sending" : "Email me a reset link"}
        </button>
      </form>
    </div>
  );
}

function stringValue(form: FormData, key: string): string {
  const value = form.get(key);
  return typeof value === "string" ? value : "";
}
