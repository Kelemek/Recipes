"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { longDate } from "@/domain/calendar";
import { planFailure, type MealEntry, type MealType, type PlanResult } from "@/domain/meals";
import type { RecipeCard } from "@/domain/recipes";
import type { SearchFilters } from "@/domain/search";
import { editEntry, placeNote, placeRecipe, removeEntry, searchRecipes } from "@/server/actions";

export function SlotSheet({
  slot,
  entries,
  onClose,
}: {
  slot: { planDate: string; mealType: MealType } | null;
  entries: MealEntry[];
  onClose: () => void;
}) {
  useEffect(() => {
    const dialog = document.getElementById("slot-sheet");
    if (!(dialog instanceof HTMLDialogElement)) return;
    if (slot && !dialog.open) dialog.showModal();
    if (!slot && dialog.open) dialog.close();
  }, [slot]);

  return (
    <dialog id="slot-sheet" aria-labelledby="slot-sheet-title" className="max-h-[85vh] overflow-y-auto" onClose={onClose}>
      {slot ? (
        <SheetBody
          key={`${slot.planDate}:${slot.mealType}`}
          slot={slot}
          entries={entries}
          requestClose={closeSheet}
        />
      ) : null}
    </dialog>
  );
}

function closeSheet() {
  const dialog = document.getElementById("slot-sheet");
  if (dialog instanceof HTMLDialogElement) dialog.close();
}

function SheetBody({
  slot,
  entries,
  requestClose,
}: {
  slot: { planDate: string; mealType: MealType };
  entries: MealEntry[];
  requestClose: () => void;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [hideMushrooms, setHideMushrooms] = useState(true);
  const [result, setResult] = useState<{ query: string; hideMushrooms: boolean; cards: RecipeCard[] } | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const trimmed = query.trim();
  const ready = result !== null && result.query === trimmed && result.hideMushrooms === hideMushrooms;
  const hits = trimmed === "" || !ready ? [] : result.cards;
  const searching = trimmed !== "" && !ready;
  const mealLabel = slot.mealType === "lunch" ? "Lunch" : "Dinner";

  useEffect(() => {
    if (trimmed === "") return;
    let active = true;
    const handle = window.setTimeout(() => {
      const filters: SearchFilters = { query: trimmed, course: null, hideMushrooms };
      void searchRecipes(filters)
        .then((cards) => {
          if (!active) return;
          setResult({ query: trimmed, hideMushrooms, cards });
        })
        .catch((error: unknown) => {
          if (!active) return;
          setResult({ query: trimmed, hideMushrooms, cards: [] });
          setMessage(error instanceof Error ? error.message : "Search failed.");
        });
    }, 200);
    return () => {
      active = false;
      window.clearTimeout(handle);
    };
  }, [trimmed, hideMushrooms]);

  async function run(action: Promise<PlanResult>) {
    try {
      const outcome = await action;
      if (!outcome.ok) {
        setMessage(planFailure(outcome.reason));
        return;
      }
      setMessage(null);
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save that meal.");
    }
  }

  return (
    <div className="grid gap-4">
      <div className="flex items-start justify-between gap-3">
        <h2 id="slot-sheet-title" className="text-2xl">
          {longDate(slot.planDate)} {mealLabel}
        </h2>
        <button type="button" className="rounded-md border border-ink/20 px-3 py-1" onClick={requestClose}>
          Close
        </button>
      </div>
      {message ? <p role="status">{message}</p> : null}
      <div>
        <label htmlFor="sheet-search">Find a recipe</label>
        <input id="sheet-search" type="search" value={query} onChange={(event) => setQuery(event.target.value)} />
      </div>
      <label htmlFor="sheet-mushrooms" className="flex items-center gap-2 font-normal">
        <input
          id="sheet-mushrooms"
          type="checkbox"
          checked={hideMushrooms}
          onChange={(event) => setHideMushrooms(event.target.checked)}
        />
        Hide mushrooms
      </label>
      {searching ? <p>Searching.</p> : null}
      {trimmed !== "" && !searching && hits.length === 0 && message === null ? (
        <p>No recipes matched. Change the word or turn off Hide mushrooms.</p>
      ) : null}
      <ul className="grid gap-2">
        {hits.map((card) => (
          <li key={card.id}>
            <button
              type="button"
              className="w-full rounded-md border border-ink/15 px-3 py-2 text-left hover:bg-white"
              onClick={() => {
                void run(placeRecipe({ planDate: slot.planDate, mealType: slot.mealType, recipeId: card.id }));
              }}
            >
              Add {card.title}
            </button>
          </li>
        ))}
      </ul>
      <form
        className="grid gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          void run(
            placeNote({
              planDate: slot.planDate,
              mealType: slot.mealType,
              title: stringValue(form, "title"),
              notes: stringValue(form, "notes"),
            }),
          );
        }}
      >
        <h3 className="text-xl">Note</h3>
        <div>
          <label htmlFor="note-title">Title</label>
          <input id="note-title" name="title" type="text" required />
        </div>
        <div>
          <label htmlFor="note-notes">Notes</label>
          <textarea id="note-notes" name="notes" />
        </div>
        <button type="submit" className="rounded-md bg-green px-4 py-2 text-paper">
          Save note
        </button>
      </form>
      <ul className="grid gap-4">
        {entries.map((entry) => (
          <li key={entry.id} className="rounded-md border border-ink/10 bg-white p-3">
            <EntryEditor entry={entry} onRun={run} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function EntryEditor({ entry, onRun }: { entry: MealEntry; onRun: (action: Promise<PlanResult>) => Promise<void> }) {
  return (
    <form
      className="grid gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        void onRun(editEntry({ id: entry.id, title: stringValue(form, "title"), notes: stringValue(form, "notes") }));
      }}
    >
      <div>
        <label htmlFor={`title-${entry.id}`}>Title</label>
        <input id={`title-${entry.id}`} name="title" type="text" defaultValue={entry.title} required />
      </div>
      <div>
        <label htmlFor={`notes-${entry.id}`}>Notes</label>
        <textarea id={`notes-${entry.id}`} name="notes" defaultValue={entry.notes} />
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="rounded-md bg-tomato px-3 py-1.5 text-paper">
          Save
        </button>
        <button
          type="button"
          className="rounded-md border border-ink/20 px-3 py-1.5"
          onClick={() => {
            void onRun(removeEntry({ id: entry.id }));
          }}
        >
          Remove
        </button>
        {entry.recipeId ? (
          <Link href={`/recipes/${entry.recipeId}`} className="rounded-md px-3 py-1.5 hover:text-tomato">
            Open recipe
          </Link>
        ) : null}
      </div>
    </form>
  );
}

function stringValue(form: FormData, key: string): string {
  const value = form.get(key);
  return typeof value === "string" ? value : "";
}
