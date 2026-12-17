"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createBrowserSupabase } from "@/lib/browser";

export function ResetForm() {
  const router = useRouter();
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  return (
    <form
      className="grid max-w-md gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const password = stringValue(form, "password");
        const confirm = stringValue(form, "confirm");
        if (password !== confirm) {
          setMessage("Those passwords do not match.");
          return;
        }
        setPending(true);
        setMessage(null);
        void createBrowserSupabase()
          .auth.updateUser({ password })
          .then(({ error }) => {
            if (error) {
              setMessage(error.message);
              setPending(false);
              return;
            }
            router.push("/");
            router.refresh();
          });
      }}
    >
      <div>
        <label htmlFor="new-password">New password</label>
        <input id="new-password" name="password" type="password" autoComplete="new-password" required minLength={8} />
      </div>
      <div>
        <label htmlFor="confirm-password">Confirm password</label>
        <input id="confirm-password" name="confirm" type="password" autoComplete="new-password" required minLength={8} />
      </div>
      {message ? <p role="status">{message}</p> : null}
      <button type="submit" className="rounded-md bg-tomato px-4 py-2 text-paper" disabled={pending}>
        {pending ? "Saving" : "Save password"}
      </button>
    </form>
  );
}

function stringValue(form: FormData, key: string): string {
  const value = form.get(key);
  return typeof value === "string" ? value : "";
}
