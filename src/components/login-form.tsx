"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { safeNextPath } from "@/domain/auth";
import { isCompleteOtp, normalizeLoginEmail, otpDigits, otpSendError, OTP_CODE_LENGTH } from "@/domain/otp";
import { createBrowserSupabase } from "@/lib/browser";
import { verifyLoginCode } from "@/server/actions";

const RESEND_MS = 60_000;

export function LoginForm({ next }: { next: string }) {
  const router = useRouter();
  const destination = safeNextPath(next);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"email" | "code">("email");
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState<"send" | "verify" | null>(null);
  const [resendUntil, setResendUntil] = useState<number | null>(null);
  const verifying = useRef(false);
  const cooldown = useCooldown(resendUntil);

  async function sendCode(target: string) {
    const normalized = normalizeLoginEmail(target);
    if (normalized === "") return;
    setPending("send");
    setMessage(null);
    const { error } = await createBrowserSupabase().auth.signInWithOtp({
      email: normalized,
      options: { shouldCreateUser: false },
    });
    setPending(null);
    if (error) {
      setMessage(otpSendError(error.message));
      return;
    }
    setEmail(normalized);
    setCode("");
    setStep("code");
    setResendUntil(Date.now() + RESEND_MS);
  }

  async function verify(token: string) {
    if (!isCompleteOtp(token) || verifying.current) return;
    verifying.current = true;
    setPending("verify");
    setMessage(null);
    const outcome = await verifyLoginCode(email, token);
    if (!outcome.ok) {
      verifying.current = false;
      setPending(null);
      setMessage(outcome.message);
      setCode("");
      return;
    }
    router.push(destination);
    router.refresh();
  }

  if (step === "code") {
    return (
      <div className="mx-auto grid w-full max-w-md gap-6">
        <div>
          <h1 className="text-4xl">Enter the code</h1>
          <p className="mt-2">
            We sent a {OTP_CODE_LENGTH}-digit code to {email}.
          </p>
        </div>
        <form
          className="grid gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void verify(code);
          }}
        >
          <div>
            <label htmlFor="otp-code">Verification code</label>
            <input
              id="otp-code"
              name="code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={OTP_CODE_LENGTH}
              value={code}
              autoFocus
              disabled={pending === "verify"}
              onChange={(event) => {
                const digits = otpDigits(event.target.value);
                setCode(digits);
                setMessage(null);
                if (isCompleteOtp(digits)) void verify(digits);
              }}
            />
          </div>
          {message ? <p role="status">{message}</p> : null}
          <button
            type="submit"
            className="min-h-11 rounded-md bg-tomato px-4 py-2 text-on-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tomato"
            disabled={pending !== null}
          >
            {pending === "verify" ? "Checking" : "Sign in"}
          </button>
          <button
            type="button"
            className="min-h-11 rounded-md border border-ink/20 px-4 py-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tomato"
            disabled={pending !== null || cooldown > 0}
            onClick={() => {
              void sendCode(email);
            }}
          >
            {pending === "send" ? "Sending" : cooldown > 0 ? `Resend code in ${cooldown}s` : "Resend code"}
          </button>
        </form>
        <button
          type="button"
          className="text-sm text-tomato underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tomato"
          onClick={() => {
            verifying.current = false;
            setStep("email");
            setCode("");
            setMessage(null);
            setPending(null);
          }}
        >
          Use a different email
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto grid w-full max-w-md gap-6">
      <div>
        <h1 className="text-4xl">Sign in</h1>
        <p className="mt-2">This kitchen is invite-only. We will email a {OTP_CODE_LENGTH}-digit code.</p>
      </div>
      <form
        className="grid gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          const value = form.get("email");
          void sendCode(typeof value === "string" ? value : "");
        }}
      >
        <div>
          <label htmlFor="email">Email</label>
          <input id="email" name="email" type="email" autoComplete="email" required defaultValue={email} />
        </div>
        {message ? <p role="status">{message}</p> : null}
        <button
          type="submit"
          className="min-h-11 rounded-md bg-tomato px-4 py-2 text-on-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tomato"
          disabled={pending !== null}
        >
          {pending === "send" ? "Sending" : "Email me a code"}
        </button>
      </form>
    </div>
  );
}

let snapshotUntil: number | null = null;
let snapshotSecond = -1;
let snapshotValue = 0;

function secondsLeft(until: number | null): number {
  const now = Date.now();
  const second = Math.floor(now / 1000);
  if (until === snapshotUntil && second === snapshotSecond) return snapshotValue;
  snapshotUntil = until;
  snapshotSecond = second;
  snapshotValue = until === null ? 0 : Math.max(0, Math.ceil((until - now) / 1000));
  return snapshotValue;
}

function subscribeSecond(onChange: () => void) {
  const id = window.setInterval(onChange, 1000);
  return () => window.clearInterval(id);
}

function useCooldown(until: number | null): number {
  return useSyncExternalStore(subscribeSecond, () => secondsLeft(until), () => 0);
}
