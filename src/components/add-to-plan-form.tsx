"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { planFailure, type PlanResult } from "@/domain/meals";
import { useLocalToday } from "@/components/use-local-today";
import { addRecipeToPlan } from "@/server/actions";

export function AddToPlanForm({ recipeId }: { recipeId: string }) {
  const router = useRouter();
  const today = useLocalToday();
  const [chosen, setChosen] = useState<string | null>(null);
  const date = chosen ?? today ?? "";
  const [state, submit, pending] = useActionState(addRecipeToPlan, null);
  useEffect(() => {
    if (state?.ok) router.refresh();
  }, [state, router]);

  return (
    <form action={submit} className="grid min-w-0 gap-3 sm:grid-cols-2">
      <input type="hidden" name="recipeId" value={recipeId} />
      <div className="min-w-0">
        <label htmlFor="plan-date">Date</label>
        <input id="plan-date" name="planDate" type="date" required value={date} onChange={(event) => setChosen(event.target.value)} />
      </div>
      <fieldset className="grid content-end gap-2">
        <legend className="font-semibold">Meal</legend>
        <label className="font-normal" htmlFor="meal-lunch">
          <input id="meal-lunch" type="radio" name="mealType" value="lunch" defaultChecked /> Lunch
        </label>
        <label className="font-normal" htmlFor="meal-dinner">
          <input id="meal-dinner" type="radio" name="mealType" value="dinner" /> Dinner
        </label>
      </fieldset>
      <div className="sm:col-span-2">
        <label htmlFor="plan-notes">Notes</label>
        <textarea id="plan-notes" name="notes" />
      </div>
      <div className="sm:col-span-2">
        <button type="submit" className="rounded-md bg-green px-4 py-2 text-on-accent" disabled={pending}>
          {pending ? "Adding" : "Add to the plan"}
        </button>
        <FormStatus state={state} />
      </div>
    </form>
  );
}

function FormStatus({ state }: { state: PlanResult | null }) {
  if (!state) return null;
  if (state.ok) return <p role="status">Added to the plan.</p>;
  return <p role="status">{planFailure(state.reason)}</p>;
}
