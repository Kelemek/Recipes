"use client";

/* eslint-disable react-hooks/refs -- @dnd-kit exposes callback refs on the drag bindings */

import { useState } from "react";
import Link from "next/link";
import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { isIsoDate, longDate, weekdayName, type PlanView } from "@/domain/calendar";
import {
  applyPlacements,
  dragSourceStyle,
  pendingPlacements,
  placementForMove,
  planFailure,
  type MealEntry,
  type MealPlacement,
  type MealType,
} from "@/domain/meals";
import type { RecipeCard } from "@/domain/recipes";
import { SEARCH_PAGE_LIMIT, searchHref, type SearchFilters } from "@/domain/search";
import { RecipePhoto } from "@/components/recipe-photo";
import { RemoveMealButton } from "@/components/remove-meal-button";
import { SlotSheet } from "@/components/slot-sheet";
import { useLocalToday } from "@/components/use-local-today";
import { moveEntry, placeRecipe } from "@/server/actions";

const dragHandleClass =
  "inline-flex h-11 min-w-11 items-center justify-center rounded-md border border-ink/20 px-2 text-xs font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tomato";

export function PlanBoard({
  anchor,
  view,
  weeks,
  entries,
  tray,
  searched,
  filters,
}: {
  anchor: string;
  view: PlanView;
  weeks: string[][];
  entries: MealEntry[];
  tray: RecipeCard[];
  searched: boolean;
  filters: SearchFilters;
}) {
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 12 } }),
  );
  const today = useLocalToday();
  const [activeId, setActiveId] = useState<string | null>(null);
  const [placements, setPlacements] = useState<MealPlacement[]>([]);
  const [trayDrops, setTrayDrops] = useState<MealEntry[]>([]);
  const [slot, setSlot] = useState<{ planDate: string; mealType: MealType } | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const activePlacements = pendingPlacements(entries, placements);
  if (activePlacements.length !== placements.length) setPlacements(activePlacements);
  const pendingDrops = trayDrops.filter((drop) => !landedDrop(entries, drop));
  if (pendingDrops.length !== trayDrops.length) setTrayDrops(pendingDrops);
  const shown = [...applyPlacements(entries, activePlacements), ...pendingDrops];

  function openSlot(planDate: string, mealType: MealType) {
    setSlot({ planDate, mealType });
  }

  function clearPlacement(id: string) {
    setPlacements((current) => current.filter((placement) => placement.id !== id));
  }

  function clearDrop(id: string) {
    setTrayDrops((current) => current.filter((drop) => drop.id !== id));
  }

  async function onDragEnd(event: DragEndEvent) {
    setActiveId(null);
    if (event.over === null) return;
    const target = parseSlot(String(event.over.id));
    const drag = parseDrag(String(event.active.id));
    if (!target || !drag) return;
    if (drag.kind === "entry") {
      const placement = placementForMove(shown, drag.entryId, target.planDate, target.mealType);
      if (placement) {
        setPlacements((current) => [...current.filter((item) => item.id !== placement.id), placement]);
      }
    }
    const drop =
      drag.kind === "recipe" ? optimisticDrop(tray, shown, drag.recipeId, target.planDate, target.mealType) : null;
    if (drop) setTrayDrops((current) => [...current.filter((item) => item.id !== drop.id), drop]);
    try {
      const result =
        drag.kind === "recipe"
          ? await placeRecipe({ planDate: target.planDate, mealType: target.mealType, recipeId: drag.recipeId })
          : await moveEntry({ id: drag.entryId, planDate: target.planDate, mealType: target.mealType });
      if (!result.ok) {
        if (drag.kind === "entry") clearPlacement(drag.entryId);
        if (drop) clearDrop(drop.id);
        setMessage(planFailure(result.reason));
        return;
      }
      if (result.change.kind === "noop") {
        if (drag.kind === "entry") clearPlacement(drag.entryId);
        if (drop) clearDrop(drop.id);
        return;
      }
      setMessage(null);
    } catch {
      if (drag.kind === "entry") clearPlacement(drag.entryId);
      if (drop) clearDrop(drop.id);
      setMessage("Could not save that meal.");
    }
  }

  const slotEntries = slot
    ? shown
        .filter((entry) => entry.planDate === slot.planDate && entry.mealType === slot.mealType)
        .sort((a, b) => a.sortOrder - b.sortOrder)
    : [];

  return (
    <DndContext
      sensors={sensors}
      onDragStart={(event: DragStartEvent) => setActiveId(String(event.active.id))}
      onDragEnd={(event) => {
        void onDragEnd(event);
      }}
      onDragCancel={() => setActiveId(null)}
    >
      <div className="grid gap-6">
        {message ? <p role="status">{message}</p> : null}
        <section className="grid gap-3">
          <h2 className="text-2xl">Search tray</h2>
          {tray.length === 0 ? (
            <p>
              {searched
                ? "No recipes matched."
                : "Search or choose filters, then drag a recipe onto lunch or dinner."}
            </p>
          ) : (
            <>
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {tray.map((card) => (
                  <li key={card.id}>
                    <TrayCard card={card} />
                  </li>
                ))}
              </ul>
              {tray.length === SEARCH_PAGE_LIMIT ? (
                <p>
                  Showing {SEARCH_PAGE_LIMIT} recipes.{" "}
                  <Link className="text-tomato underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tomato" href={searchHref("/", filters)}>
                    Open the full recipe search
                  </Link>
                  .
                </p>
              ) : null}
            </>
          )}
        </section>
        {view === "month" ? (
          <div className="hidden grid-cols-7 gap-1 text-center text-sm font-semibold sm:grid">
            {(weeks[0] ?? []).map((iso) => (
              <div key={iso}>{weekdayName(iso).slice(0, 3)}</div>
            ))}
          </div>
        ) : null}
        <div className="grid min-w-0 gap-3">
          {weeks.map((week) => (
            <div
              key={week.join("-")}
              className={
                view === "month"
                  ? "grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-7 sm:gap-1"
                  : "grid min-w-0 gap-3 lg:grid-cols-7"
              }
            >
              {week.map((iso) => (
                <DayColumn
                  key={iso}
                  iso={iso}
                  view={view}
                  inMonth={iso.slice(0, 7) === anchor.slice(0, 7)}
                  today={today === iso}
                  entries={shown}
                  onOpen={openSlot}
                />
              ))}
            </div>
          ))}
        </div>
      </div>
      <DragOverlay dropAnimation={null}>
        {activeId ? <div className="theme-overlay rounded-md border border-ink/25 bg-card px-3 py-2">{dragTitle(activeId, shown, tray)}</div> : null}
      </DragOverlay>
      <SlotSheet slot={slot} entries={slotEntries} filters={filters} onClose={() => setSlot(null)} />
    </DndContext>
  );
}

function DayColumn({
  iso,
  view,
  inMonth,
  today,
  entries,
  onOpen,
}: {
  iso: string;
  view: PlanView;
  inMonth: boolean;
  today: boolean;
  entries: MealEntry[];
  onOpen: (planDate: string, mealType: MealType) => void;
}) {
  const day = Number(iso.slice(8, 10));
  return (
    <section
      className={`min-w-0 max-w-full overflow-hidden rounded-lg border border-ink/10 bg-card/70 p-2 ${today ? "ring-2 ring-tomato" : ""} ${view === "month" && !inMonth ? "opacity-50" : ""}`}
    >
      <h3 className={`min-w-0 truncate ${view === "week" ? "text-lg" : "text-sm"}`}>
        {view === "week" ? longDate(iso) : `${longDate(iso).split(",")[0]} ${day}`}
      </h3>
      <MealSlot date={iso} mealType="lunch" entries={entries} onOpen={onOpen} compact={view === "month"} />
      <MealSlot date={iso} mealType="dinner" entries={entries} onOpen={onOpen} compact={view === "month"} />
    </section>
  );
}

function MealSlot({
  date,
  mealType,
  entries,
  onOpen,
  compact,
}: {
  date: string;
  mealType: MealType;
  entries: MealEntry[];
  onOpen: (planDate: string, mealType: MealType) => void;
  compact: boolean;
}) {
  const droppable = useDroppable({ id: `slot:${date}:${mealType}` });
  const slotEntries = entries
    .filter((entry) => entry.planDate === date && entry.mealType === mealType)
    .sort((a, b) => a.sortOrder - b.sortOrder);
  const label = mealType === "lunch" ? "Lunch" : "Dinner";
  return (
    <div
      ref={droppable.setNodeRef}
      className={`mt-2 min-h-16 min-w-0 max-w-full overflow-hidden rounded-md p-1 ${droppable.isOver ? "bg-green/15" : "bg-paper"}`}
    >
      <div className="mb-1 flex min-w-0 flex-wrap items-center justify-between gap-1">
        <p className="min-w-0 truncate text-xs font-semibold uppercase tracking-wide">{label}</p>
        <button
          type="button"
          className="min-h-11 max-w-full text-sm text-tomato underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tomato"
          aria-label={`Open ${longDate(date)} ${label}`}
          onClick={() => onOpen(date, mealType)}
        >
          {compact ? "Open" : `Open ${label}`}
        </button>
      </div>
      <ul className="grid min-w-0 max-w-full gap-1 overflow-hidden">
        {slotEntries.map((entry) => (
          <li key={entry.id} className="min-w-0 max-w-full overflow-hidden">
            <PlanChip entry={entry} onOpen={() => onOpen(date, mealType)} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function PlanChip({ entry, onOpen }: { entry: MealEntry; onOpen: () => void }) {
  const draggable = useDraggable({ id: `entry:${entry.id}` });
  return (
    <div
      ref={draggable.setNodeRef}
      style={dragSourceStyle(draggable.isDragging)}
      className="grid min-w-0 max-w-full gap-1 overflow-hidden rounded bg-card px-2 py-1 text-sm"
    >
      <button
        type="button"
        className={`${dragHandleClass} w-full max-w-full`}
        aria-label={`Drag ${entry.title}`}
        {...draggable.listeners}
        {...draggable.attributes}
      >
        Drag
      </button>
      {entry.recipeId ? (
        <Link
          href={`/recipes/${entry.recipeId}`}
          className="min-w-0 max-w-full whitespace-normal break-words text-left hover:text-tomato focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tomato"
        >
          <PlanChipTitle title={entry.title} />
        </Link>
      ) : (
        <button
          type="button"
          className="min-w-0 max-w-full whitespace-normal break-words text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tomato"
          onClick={onOpen}
        >
          <PlanChipTitle title={entry.title} />
        </button>
      )}
      {entry.id.startsWith("optimistic:") ? null : (
        <RemoveMealButton
          id={entry.id}
          title={entry.title}
          className="max-w-full justify-self-start text-xs text-tomato underline disabled:opacity-60"
        />
      )}
    </div>
  );
}

function PlanChipTitle({ title }: { title: string }) {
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

function TrayCard({ card }: { card: RecipeCard }) {
  const draggable = useDraggable({ id: `recipe:${card.id}` });
  return (
    <article className="relative min-w-0 overflow-hidden rounded-lg border border-ink/10 bg-card has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-tomato">
      <RecipePhoto title={card.title} photoPath={card.photoPath} className="h-28" />
      <div className="grid gap-2 p-3">
        <h3 className="text-lg leading-tight">
          <Link
            href={`/recipes/${card.id}`}
            className="text-left hover:text-tomato focus-visible:outline-hidden"
          >
            {card.title}
          </Link>
        </h3>
        <p className="text-sm text-muted">{card.course ?? "No course"}</p>
        <button
          type="button"
          className={dragHandleClass}
          aria-label={`Drag ${card.title}`}
          style={dragSourceStyle(draggable.isDragging)}
          ref={draggable.setNodeRef}
          {...draggable.listeners}
          {...draggable.attributes}
        >
          Drag
        </button>
      </div>
    </article>
  );
}

function optimisticDrop(
  tray: RecipeCard[],
  entries: MealEntry[],
  recipeId: string,
  planDate: string,
  mealType: MealType,
): MealEntry | null {
  const card = tray.find((item) => item.id === recipeId);
  if (!card) return null;
  let sortOrder = 0;
  for (const entry of entries) {
    if (entry.planDate !== planDate || entry.mealType !== mealType) continue;
    sortOrder = Math.max(sortOrder, entry.sortOrder + 1);
  }
  return {
    id: `optimistic:${recipeId}:${planDate}:${mealType}`,
    planDate,
    mealType,
    recipeId,
    title: card.title,
    notes: "",
    sortOrder,
  };
}

function landedDrop(entries: readonly MealEntry[], drop: MealEntry): boolean {
  return entries.some(
    (entry) =>
      entry.recipeId === drop.recipeId &&
      entry.planDate === drop.planDate &&
      entry.mealType === drop.mealType &&
      entry.title === drop.title,
  );
}

function parseDrag(id: string): { kind: "recipe"; recipeId: string } | { kind: "entry"; entryId: string } | null {
  if (id.startsWith("recipe:")) {
    const recipeId = id.slice("recipe:".length);
    return recipeId === "" ? null : { kind: "recipe", recipeId };
  }
  if (id.startsWith("entry:")) {
    const entryId = id.slice("entry:".length);
    return entryId === "" ? null : { kind: "entry", entryId };
  }
  return null;
}

function parseSlot(id: string): { planDate: string; mealType: MealType } | null {
  const match = /^slot:(\d{4}-\d{2}-\d{2}):(lunch|dinner)$/.exec(id);
  if (!match) return null;
  const planDate = match[1];
  const meal = match[2];
  if (!planDate || (meal !== "lunch" && meal !== "dinner") || !isIsoDate(planDate)) return null;
  return { planDate, mealType: meal };
}

function dragTitle(id: string, entries: MealEntry[], tray: RecipeCard[]): string {
  const drag = parseDrag(id);
  if (!drag) return "Meal";
  switch (drag.kind) {
    case "recipe":
      return tray.find((card) => card.id === drag.recipeId)?.title ?? "Recipe";
    case "entry":
      return entries.find((entry) => entry.id === drag.entryId)?.title ?? "Meal";
    default: {
      const unreachable: never = drag;
      return unreachable;
    }
  }
}
