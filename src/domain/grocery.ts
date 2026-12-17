export const GROCERY_NAME_MAX = 200;

export type GroceryListStatus = "open" | "closed";

export type GroceryList = {
  id: string;
  status: GroceryListStatus;
};

export type GroceryItem = {
  id: string;
  listId: string;
  name: string;
  held: boolean;
  requestedBy: string | null;
  requestedLabel: string | null;
};

export type GroceryFailure = "blank" | "long" | "missing" | "empty" | "no-list";

export type GroceryAck = { ok: true; id: string } | { ok: false; reason: GroceryFailure };

export type GroceryOrderResult = { ok: true; nextListId: string | null } | { ok: false; reason: GroceryFailure };

export type GrocerySnapshot = {
  lists: GroceryList[];
  items: GroceryItem[];
};

type GroceryName = { ok: true; name: string } | { ok: false; reason: "blank" | "long" };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isGroceryFailure(value: string): value is GroceryFailure {
  switch (value) {
    case "blank":
    case "long":
    case "missing":
    case "empty":
    case "no-list":
      return true;
    default:
      return false;
  }
}

export function cleanGroceryName(name: string): GroceryName {
  const trimmed = name.trim();
  if (trimmed === "") return { ok: false, reason: "blank" };
  if (trimmed.length > GROCERY_NAME_MAX) return { ok: false, reason: "long" };
  return { ok: true, name: trimmed };
}

export function groceryFailure(reason: GroceryFailure): string {
  switch (reason) {
    case "blank":
      return "Add a name before saving.";
    case "long":
      return "Keep the item name under 200 characters.";
    case "missing":
      return "That item is no longer on the open list.";
    case "empty":
      return "Add an item before marking the list ordered.";
    case "no-list":
      return "There is no open grocery list.";
    default: {
      const unreachable: never = reason;
      return unreachable;
    }
  }
}

export function groceryRequesterDisplay(label: string | null): string | null {
  if (label === null) return null;
  const trimmed = label.trim();
  if (trimmed === "") return null;
  const at = trimmed.indexOf("@");
  if (at > 0) return trimmed.slice(0, at);
  return trimmed;
}

export function suggestGroceryNames(names: readonly string[], query: string, limit = 8): string[] {
  const needle = query.trim().toLocaleLowerCase();
  const seen = new Set<string>();
  const matches: string[] = [];
  const cap = limit < 1 ? 0 : limit;
  for (const name of names) {
    const trimmed = name.trim();
    if (trimmed === "") continue;
    const key = trimmed.toLocaleLowerCase();
    if (seen.has(key)) continue;
    if (needle !== "" && !key.startsWith(needle)) continue;
    seen.add(key);
    matches.push(trimmed);
    if (matches.length >= cap) break;
  }
  return matches;
}

export function groceryCopyText(items: readonly GroceryItem[]): string {
  return items
    .filter((item) => !item.held)
    .map((item) => item.name)
    .join("\n");
}

export function setGroceryHeld(
  items: readonly GroceryItem[],
  id: string,
  held: boolean,
): { ok: true; items: GroceryItem[] } | { ok: false; reason: "missing" } {
  if (!items.some((item) => item.id === id)) return { ok: false, reason: "missing" };
  return {
    ok: true,
    items: items.map((item) => (item.id === id ? { ...item, held } : { ...item })),
  };
}

export function withGroceryName(
  items: readonly GroceryItem[],
  id: string,
  name: string,
): { ok: true; items: GroceryItem[] } | { ok: false; reason: "blank" | "long" | "missing" } {
  const cleaned = cleanGroceryName(name);
  if (!cleaned.ok) return cleaned;
  if (!items.some((item) => item.id === id)) return { ok: false, reason: "missing" };
  return {
    ok: true,
    items: items.map((item) => (item.id === id ? { ...item, name: cleaned.name } : { ...item })),
  };
}

export function withoutGroceryItem(
  items: readonly GroceryItem[],
  id: string,
): { ok: true; items: GroceryItem[] } | { ok: false; reason: "missing" } {
  if (!items.some((item) => item.id === id)) return { ok: false, reason: "missing" };
  return { ok: true, items: items.filter((item) => item.id !== id).map((item) => ({ ...item })) };
}

export function planGroceryOrder(
  list: GroceryList | null,
  items: readonly GroceryItem[],
): { ok: true; carried: GroceryItem[] } | { ok: false; reason: "no-list" | "empty" } {
  if (!list || list.status !== "open") return { ok: false, reason: "no-list" };
  const onList = items.filter((item) => item.listId === list.id);
  if (onList.length === 0) return { ok: false, reason: "empty" };
  return { ok: true, carried: onList.filter((item) => item.held).map((item) => ({ ...item })) };
}

export function applyGroceryOrder(
  lists: readonly GroceryList[],
  items: readonly GroceryItem[],
  nextListId: string,
  nextItemIds: readonly string[],
): { ok: true; snapshot: GrocerySnapshot } | { ok: false; reason: "no-list" | "empty" | "missing" } {
  const open = lists.filter((list) => list.status === "open");
  if (open.length !== 1) return { ok: false, reason: "no-list" };
  const list = open[0];
  if (!list) return { ok: false, reason: "no-list" };
  const onList = items.filter((item) => item.listId === list.id);
  if (onList.length === 0) return { ok: false, reason: "empty" };

  const carried = onList.filter((item) => item.held);
  const closedLists = lists.map((entry) => (entry.id === list.id ? closeList(entry.id) : { ...entry }));
  const kept = items.flatMap((item) => {
    if (item.listId === list.id && item.held) return [];
    return [{ ...item }];
  });

  if (carried.length === 0) {
    return { ok: true, snapshot: { lists: closedLists, items: kept } };
  }

  if (nextListId.trim() === "" || nextItemIds.length < carried.length) {
    return { ok: false, reason: "missing" };
  }
  if (closedLists.some((entry) => entry.id === nextListId)) return { ok: false, reason: "missing" };

  const ids = nextItemIds.slice(0, carried.length);
  const uniqueIds = new Set(ids);
  if (uniqueIds.size !== ids.length) return { ok: false, reason: "missing" };
  const used = new Set(kept.map((item) => item.id));
  if (ids.some((id) => id.trim() === "" || used.has(id))) return { ok: false, reason: "missing" };

  const moved: GroceryItem[] = [];
  for (let index = 0; index < carried.length; index += 1) {
    const item = carried[index];
    const id = ids[index];
    if (!item || !id) return { ok: false, reason: "missing" };
    moved.push({
      id,
      listId: nextListId,
      name: item.name,
      held: false,
      requestedBy: item.requestedBy,
      requestedLabel: item.requestedLabel,
    });
  }

  return {
    ok: true,
    snapshot: {
      lists: [...closedLists, { id: nextListId, status: "open" }],
      items: [...kept, ...moved],
    },
  };
}

export function parseGroceryList(value: unknown): GroceryList | null {
  if (!isRecord(value)) return null;
  const id = value.id;
  const status = value.status;
  if (typeof id !== "string" || id === "") return null;
  if (status !== "open" && status !== "closed") return null;
  return { id, status };
}

export function parseGroceryItem(value: unknown): GroceryItem | null {
  if (!isRecord(value)) return null;
  const id = value.id;
  const listId = value.list_id;
  const name = value.name;
  const held = value.held;
  if (typeof id !== "string" || id === "" || typeof listId !== "string" || listId === "") return null;
  if (typeof name !== "string" || typeof held !== "boolean") return null;
  const cleaned = cleanGroceryName(name);
  if (!cleaned.ok) return null;
  const requestedBy = value.requested_by;
  const requestedLabel = value.requested_label;
  return {
    id,
    listId,
    name: cleaned.name,
    held,
    requestedBy: typeof requestedBy === "string" && requestedBy !== "" ? requestedBy : null,
    requestedLabel: typeof requestedLabel === "string" && requestedLabel.trim() !== "" ? requestedLabel.trim() : null,
  };
}

export function parseGroceryItems(value: unknown): GroceryItem[] | null {
  if (!Array.isArray(value)) return null;
  const items: GroceryItem[] = [];
  for (const row of value) {
    const item = parseGroceryItem(row);
    if (!item) return null;
    items.push(item);
  }
  return items;
}

export function groceryNamesFromRows(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const names: string[] = [];
  for (const row of value) {
    if (!isRecord(row) || typeof row.name !== "string") continue;
    names.push(row.name);
  }
  return names;
}

function closeList(id: string): GroceryList {
  return { id, status: "closed" };
}

function parseJson(value: string): unknown {
  return JSON.parse(value);
}

function rpcRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value === "string") {
    try {
      return rpcRecord(parseJson(value));
    } catch {
      return null;
    }
  }
  return isRecord(value) ? value : null;
}

export function parseGroceryAck(value: unknown): GroceryAck | null {
  const record = rpcRecord(value);
  if (!record) return null;
  if (record.ok === true && typeof record.id === "string" && record.id !== "") {
    return { ok: true, id: record.id };
  }
  if (record.ok === false && typeof record.reason === "string" && isGroceryFailure(record.reason)) {
    return { ok: false, reason: record.reason };
  }
  return null;
}

export function parseGroceryOrder(value: unknown): GroceryOrderResult | null {
  const record = rpcRecord(value);
  if (!record) return null;
  if (record.ok === true) {
    const nextListId = record.nextListId;
    if (nextListId === null) return { ok: true, nextListId: null };
    if (typeof nextListId === "string" && nextListId !== "") return { ok: true, nextListId };
    return null;
  }
  if (record.ok === false && typeof record.reason === "string" && isGroceryFailure(record.reason)) {
    return { ok: false, reason: record.reason };
  }
  return null;
}
