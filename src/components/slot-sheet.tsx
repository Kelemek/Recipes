"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { isIsoDate, longDate } from "@/domain/calendar";
import { isMealType, planFailure, type MealEntry, type MealType, type PlanResult } from "@/domain/meals";
import type { RecipeCard } from "@/domain/recipes";
import type { SearchFilters } from "@/domain/search";
import { RecipePhoto } from "@/components/recipe-photo";
import { VoiceInputField } from "@/components/voice-input-field";
import { blurActiveElement, closeDialogAfterBlur } from "@/lib/ios-viewport";
import { editEntry, moveEntry, placeNote, placeRecipe, removeEntry, searchRecipes } from "@/server/actions";

export function SlotSheet({
  slot,
  entries,
  filters,
  onClose,
}: {
  slot: { planDate: string; mealType: MealType } | null;
  entries: MealEntry[];
  filters: SearchFilters;
  onClose: () => void;
}) {
  useEffect(() => {
    const dialog = document.getElementById("slot-sheet");
    if (!(dialog instanceof HTMLDialogElement)) return;
    if (slot && !dialog.open) dialog.showModal();
    if (!slot && dialog.open) closeDialogAfterBlur(dialog);
  }, [slot]);

  return (
    <dialog
      id="slot-sheet"
      aria-labelledby="slot-sheet-title"
      className="max-h-[85vh] overflow-y-auto"
      onClose={onClose}
      onCancel={() => {
        blurActiveElement();
      }}
    >
      {slot ? (
        <SheetBody
          key={`${slot.planDate}:${slot.mealType}`}
          slot={slot}
          entries={entries}
          filters={filters}
          requestClose={closeSheet}
        />
      ) : null}
    </dialog>
  );
}

function closeSheet() {
  const dialog = document.getElementById("slot-sheet");
  if (dialog instanceof HTMLDialogElement) closeDialogAfterBlur(dialog);
}

function SheetBody({
  slot,
  entries,
  filters,
  requestClose,
}: {
  slot: { planDate: string; mealType: MealType };
  entries: MealEntry[];
  filters: SearchFilters;
  requestClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<{ query: string; cards: RecipeCard[] } | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const saving = useRef(false);
  const trimmed = query.trim();
  const ready = result !== null && result.query === trimmed;
  const hits = trimmed === "" || !ready ? [] : result.cards;
  const searching = trimmed !== "" && !ready;
  const mealLabel = slot.mealType === "lunch" ? "Lunch" : "Dinner";

  useEffect(() => {
    if (trimmed === "") return;
    let active = true;
    const handle = window.setTimeout(() => {
      const next: SearchFilters = {
        query: trimmed,
        course: filters.course,
        cuisine: filters.cuisine,
        mainIngredient: filters.mainIngredient,
        hideMushrooms: filters.hideMushrooms,
      };
      void searchRecipes(next)
        .then((cards) => {
          if (!active) return;
          setResult({ query: trimmed, cards });
        })
        .catch(() => {
          if (!active) return;
          setResult({ query: trimmed, cards: [] });
          setMessage("Search failed.");
        });
    }, 200);
    return () => {
      active = false;
      window.clearTimeout(handle);
    };
  }, [filters.course, filters.cuisine, filters.hideMushrooms, filters.mainIngredient, trimmed]);

  async function run(action: () => Promise<PlanResult>): Promise<boolean> {
    if (saving.current) return false;
    saving.current = true;
    setPending(true);
    try {
      const outcome = await action();
      if (!outcome.ok) {
        setMessage(planFailure(outcome.reason));
        return false;
      }
      setMessage(null);
      return true;
    } catch {
      setMessage("Could not save that meal.");
      return false;
    } finally {
      saving.current = false;
      setPending(false);
    }
  }

  function clearSearch() {
    setQuery("");
    setResult(null);
  }

  return (
    <div className="grid gap-4">
      <div className="flex items-start justify-between gap-3">
        <h2 id="slot-sheet-title" className="text-2xl">
          {longDate(slot.planDate)} {mealLabel}
        </h2>
        <button
          type="button"
          className="min-h-11 rounded-md border border-ink/20 px-3 py-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tomato"
          onClick={requestClose}
        >
          Close
        </button>
      </div>
      {message ? <p role="status">{message}</p> : null}
      <div>
        <label htmlFor="sheet-search">Find a recipe</label>
        <VoiceInputField
          id="sheet-search"
          type="search"
          value={query}
          onChange={setQuery}
        />
      </div>
      {searching ? <p role="status">Searching recipes.</p> : null}
      {trimmed !== "" && !searching && hits.length === 0 && message === null ? (
        <p>No recipes matched.</p>
      ) : null}
      <ul className="grid gap-2">
        {hits.map((card) => (
          <li key={card.id}>
            <button
              type="button"
              aria-label={`Add ${card.title}`}
              className="grid min-h-11 w-full gap-2 overflow-hidden rounded-md border border-ink/15 p-0 text-left hover:bg-lift disabled:opacity-60"
              disabled={pending}
              onClick={() => {
                void run(() =>
                  placeRecipe({ planDate: slot.planDate, mealType: slot.mealType, recipeId: card.id }),
                ).then((ok) => {
                  if (ok) clearSearch();
                });
              }}
            >
              <span className="block w-full overflow-hidden">
                <RecipePhoto
                  title={card.title}
                  photoPath={card.photoPath}
                  className="h-28 w-full"
                  sizes="(max-width: 640px) 90vw, 28rem"
                />
              </span>
              <span className="min-w-0 max-w-full px-3 pb-2 whitespace-normal break-words">
                <SlotResultTitle title={card.title} />
              </span>
            </button>
          </li>
        ))}
      </ul>
      <form
        className="grid gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          void run(() =>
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
        <button
          type="submit"
          className="min-h-11 rounded-md bg-green px-4 py-2 text-on-accent disabled:opacity-60"
          disabled={pending}
        >
          {pending ? "Saving" : "Save note"}
        </button>
      </form>
      <ul className="grid gap-4">
        {entries.map((entry) => (
          <li key={entry.id} className="rounded-md border border-ink/10 bg-card p-3">
            <EntryEditor entry={entry} pending={pending} onRun={run} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function EntryEditor({
  entry,
  pending,
  onRun,
}: {
  entry: MealEntry;
  pending: boolean;
  onRun: (action: () => Promise<PlanResult>) => Promise<boolean>;
}) {
  const [planDate, setPlanDate] = useState(entry.planDate);
  const [mealType, setMealType] = useState<MealType>(entry.mealType);
  return (
    <form
      className="grid gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        void onRun(() => editEntry({ id: entry.id, title: stringValue(form, "title"), notes: stringValue(form, "notes") }));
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
      <div className="grid gap-2 sm:grid-cols-2">
        <div>
          <label htmlFor={`date-${entry.id}`}>Date</label>
          <input
            id={`date-${entry.id}`}
            type="date"
            value={planDate}
            onChange={(event) => setPlanDate(event.target.value)}
          />
        </div>
        <div>
          <label htmlFor={`meal-${entry.id}`}>Meal</label>
          <select
            id={`meal-${entry.id}`}
            value={mealType}
            onChange={(event) => {
              if (isMealType(event.target.value)) setMealType(event.target.value);
            }}
          >
            <option value="lunch">Lunch</option>
            <option value="dinner">Dinner</option>
          </select>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          className="min-h-11 rounded-md bg-tomato px-3 py-1.5 text-on-accent disabled:opacity-60"
          disabled={pending}
        >
          {pending ? "Saving" : "Save"}
        </button>
        <button
          type="button"
          className="min-h-11 rounded-md border border-ink/20 px-3 py-1.5 disabled:opacity-60"
          disabled={pending}
          onClick={() => {
            if (!isIsoDate(planDate)) return;
            void onRun(() => moveEntry({ id: entry.id, planDate, mealType }));
          }}
        >
          Move
        </button>
        <button
          type="button"
          className="min-h-11 rounded-md border border-ink/20 px-3 py-1.5 disabled:opacity-60"
          disabled={pending}
          onClick={() => {
            void onRun(() => removeEntry({ id: entry.id }));
          }}
        >
          Remove
        </button>
        {entry.recipeId ? (
          <Link
            href={`/recipes/${entry.recipeId}`}
            className="min-h-11 rounded-md px-3 py-1.5 hover:text-tomato focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tomato"
          >
            Open recipe
          </Link>
        ) : null}
      </div>
    </form>
  );
}

function SlotResultTitle({ title }: { title: string }) {
  return title.split(/(\s+)/).map((part, index) =>
    part.trim() === "" ? (
      part
    ) : (
      <span key={`${index}-${part}`} className="inline-block max-w-full truncate align-bottom">
        {part}
      </span>
    ),
  );
}

function stringValue(form: FormData, key: string): string {
  const value = form.get(key);
  return typeof value === "string" ? value : "";
}
