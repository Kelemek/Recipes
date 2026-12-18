export type MealType = "lunch" | "dinner";

export type MealEntry = {
  id: string;
  planDate: string;
  mealType: MealType;
  recipeId: string | null;
  title: string;
  notes: string;
  sortOrder: number;
};

export type MealDraft =
  | {
      kind: "recipe";
      planDate: string;
      mealType: MealType;
      recipeId: string;
      title: string;
      notes: string;
    }
  | {
      kind: "note";
      planDate: string;
      mealType: MealType;
      title: string;
      notes: string;
    };

export type MealChange =
  | {
      kind: "insert";
      planDate: string;
      mealType: MealType;
      recipeId: string | null;
      title: string;
      notes: string;
      sortOrder: number;
    }
  | { kind: "move"; id: string; planDate: string; mealType: MealType; sortOrder: number }
  | { kind: "edit"; id: string; title: string; notes: string }
  | { kind: "remove"; id: string }
  | { kind: "noop" };

export type PlanResult = { ok: true; change: MealChange } | { ok: false; reason: "empty-title" | "missing" };

export function isMealType(value: string): value is MealType {
  return value === "lunch" || value === "dinner";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requiredTitle(title: string): string | null {
  const trimmed = title.trim();
  return trimmed === "" ? null : trimmed;
}

function nextSort(entries: readonly MealEntry[], planDate: string, mealType: MealType): number {
  let max: number | null = null;
  for (const entry of entries) {
    if (entry.planDate !== planDate || entry.mealType !== mealType) continue;
    max = max === null ? entry.sortOrder : Math.max(max, entry.sortOrder);
  }
  return max === null ? 0 : max + 1;
}

export function appendMeal(entries: readonly MealEntry[], draft: MealDraft): PlanResult {
  const title = requiredTitle(draft.title);
  if (title === null) return { ok: false, reason: "empty-title" };
  let recipeId: string | null;
  switch (draft.kind) {
    case "recipe":
      recipeId = draft.recipeId;
      break;
    case "note":
      recipeId = null;
      break;
    default: {
      const unreachable: never = draft;
      return unreachable;
    }
  }
  return {
    ok: true,
    change: {
      kind: "insert",
      planDate: draft.planDate,
      mealType: draft.mealType,
      recipeId,
      title,
      notes: draft.notes.trim(),
      sortOrder: nextSort(entries, draft.planDate, draft.mealType),
    },
  };
}

export function moveMeal(
  entries: readonly MealEntry[],
  id: string,
  planDate: string,
  mealType: MealType,
): PlanResult {
  const entry = entries.find((item) => item.id === id);
  if (!entry) return { ok: false, reason: "missing" };
  if (entry.planDate === planDate && entry.mealType === mealType) {
    return { ok: true, change: { kind: "noop" } };
  }
  return {
    ok: true,
    change: {
      kind: "move",
      id,
      planDate,
      mealType,
      sortOrder: nextSort(entries, planDate, mealType),
    },
  };
}

export function editMeal(entries: readonly MealEntry[], id: string, title: string, notes: string): PlanResult {
  const entry = entries.find((item) => item.id === id);
  if (!entry) return { ok: false, reason: "missing" };
  const trimmed = requiredTitle(title);
  if (trimmed === null) return { ok: false, reason: "empty-title" };
  return { ok: true, change: { kind: "edit", id, title: trimmed, notes: notes.trim() } };
}

export function removeMeal(entries: readonly MealEntry[], id: string): PlanResult {
  if (!entries.some((entry) => entry.id === id)) return { ok: false, reason: "missing" };
  return { ok: true, change: { kind: "remove", id } };
}

export function dragSourceStyle(isDragging: boolean): { opacity: 0 } | undefined {
  if (!isDragging) return undefined;
  return { opacity: 0 };
}

export type MealPlacement = {
  id: string;
  planDate: string;
  mealType: MealType;
  sortOrder: number;
};

export function placementForMove(
  entries: readonly MealEntry[],
  id: string,
  planDate: string,
  mealType: MealType,
): MealPlacement | null {
  const result = moveMeal(entries, id, planDate, mealType);
  if (!result.ok) return null;
  switch (result.change.kind) {
    case "move":
      return {
        id: result.change.id,
        planDate: result.change.planDate,
        mealType: result.change.mealType,
        sortOrder: result.change.sortOrder,
      };
    case "noop":
    case "insert":
    case "edit":
    case "remove":
      return null;
    default: {
      const unreachable: never = result.change;
      return unreachable;
    }
  }
}

export function applyPlacements(entries: readonly MealEntry[], placements: readonly MealPlacement[]): MealEntry[] {
  if (placements.length === 0) return entries.slice();
  const byId = new Map(placements.map((placement) => [placement.id, placement]));
  return entries.map((entry) => {
    const placement = byId.get(entry.id);
    if (!placement) return entry;
    return {
      ...entry,
      planDate: placement.planDate,
      mealType: placement.mealType,
      sortOrder: placement.sortOrder,
    };
  });
}

export function pendingPlacements(
  entries: readonly MealEntry[],
  placements: readonly MealPlacement[],
): MealPlacement[] {
  return placements.filter((placement) => {
    const current = entries.find((entry) => entry.id === placement.id);
    if (!current) return false;
    return current.planDate !== placement.planDate || current.mealType !== placement.mealType;
  });
}

export function planFailure(reason: "empty-title" | "missing"): string {
  switch (reason) {
    case "empty-title":
      return "Add a title before saving.";
    case "missing":
      return "That recipe or meal is no longer available.";
    default: {
      const unreachable: never = reason;
      return unreachable;
    }
  }
}

function readSort(value: unknown): number | null {
  if (typeof value === "number" && Number.isInteger(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isInteger(parsed)) return parsed;
  }
  return null;
}

export function parseMealEntry(value: unknown): MealEntry | null {
  if (!isRecord(value)) return null;
  const id = value.id;
  const planDate = value.plan_date;
  const title = value.title;
  const mealType = value.meal_type;
  const sortOrder = readSort(value.sort_order);
  if (typeof id !== "string" || typeof planDate !== "string" || typeof title !== "string") return null;
  if (title.trim() === "") return null;
  if (mealType !== "lunch" && mealType !== "dinner") return null;
  if (sortOrder === null) return null;
  const recipeId = value.recipe_id;
  const notes = value.notes;
  return {
    id,
    planDate,
    mealType,
    recipeId: typeof recipeId === "string" && recipeId !== "" ? recipeId : null,
    title: title.trim(),
    notes: typeof notes === "string" ? notes : "",
    sortOrder,
  };
}

export function parseMealEntries(value: unknown): MealEntry[] | null {
  if (!Array.isArray(value)) return null;
  const entries: MealEntry[] = [];
  for (const row of value) {
    const entry = parseMealEntry(row);
    if (!entry) return null;
    entries.push(entry);
  }
  return entries;
}

export type MealWriteAck = { ok: true; id: string; noop: boolean } | { ok: false; reason: "empty-title" | "missing" };

export function parseMealWriteAck(value: unknown): MealWriteAck | null {
  const record = rpcRecord(value);
  if (!record) return null;
  if (record.ok === true && typeof record.id === "string" && record.id !== "") {
    return { ok: true, id: record.id, noop: record.noop === true };
  }
  if (record.ok === false && (record.reason === "empty-title" || record.reason === "missing")) {
    return { ok: false, reason: record.reason };
  }
  return null;
}

function rpcRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value === "string") {
    try {
      return rpcRecord(JSON.parse(value));
    } catch {
      return null;
    }
  }
  return isRecord(value) ? value : null;
}
