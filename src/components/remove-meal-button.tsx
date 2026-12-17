"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { planFailure } from "@/domain/meals";
import { removeEntry } from "@/server/actions";

export function RemoveMealButton({ id, title, className }: { id: string; title: string; className?: string }) {
  const router = useRouter();
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function remove() {
    setPending(true);
    setMessage(null);
    try {
      const outcome = await removeEntry({ id });
      if (!outcome.ok) {
        setMessage(planFailure(outcome.reason));
        return;
      }
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not remove that meal.");
    } finally {
      setPending(false);
    }
  }

  return (
    <span className="inline-flex flex-col items-start">
      <button
        type="button"
        className={className ?? "text-sm text-tomato underline disabled:opacity-60"}
        aria-label={`Remove ${title} from the plan`}
        disabled={pending}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={() => {
          void remove();
        }}
      >
        {pending ? "Removing" : "Remove"}
      </button>
      {message ? (
        <span role="status" className="text-xs">
          {message}
        </span>
      ) : null}
    </span>
  );
}
