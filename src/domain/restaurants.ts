import { isUuid } from "@/domain/recipes";

export const DEFAULT_ORDER_MEMBERS = ["Dad", "Mom", "Corey", "Taylor"] as const;

export const RESTAURANT_NAME_MAX = 80;
export const RESTAURANT_NOTES_MAX = 500;
export const RESTAURANT_CUISINE_MAX = 80;
export const RESTAURANT_MENU_URL_MAX = 500;
export const RESTAURANT_MEMBER_MAX = 80;
export const RESTAURANT_ORDER_MAX = 2000;

export type RestaurantOrder = {
  id: string;
  memberName: string;
  orderText: string;
  sortOrder: number;
};

export type Restaurant = {
  id: string;
  name: string;
  notes: string | null;
  cuisine: string | null;
  menuUrl: string | null;
  timesOrdered: number;
  orders: RestaurantOrder[];
};

export type OrderInput = {
  id: string | null;
  memberName: string;
  orderText: string;
};

export type RestaurantInput = {
  id: string | null;
  name: string;
  notes: string;
  cuisine: string;
  menuUrl: string;
  orders: OrderInput[];
};

export type PreparedOrder = {
  id: string | null;
  memberName: string;
  orderText: string;
  sortOrder: number;
};

export type PreparedRestaurant = {
  name: string;
  notes: string | null;
  cuisine: string | null;
  menuUrl: string | null;
  orders: PreparedOrder[];
};

export const TIMES_ORDERED_CHOICES = [
  { value: "any", label: "Any number" },
  { value: "0", label: "Not yet" },
  { value: "1", label: "At least 1" },
  { value: "3", label: "At least 3" },
  { value: "5", label: "At least 5" },
  { value: "10", label: "At least 10" },
] as const;

export type TimesOrderedFilter = (typeof TIMES_ORDERED_CHOICES)[number]["value"];

export type RestaurantListFilters = {
  query: string;
  cuisine: string | null;
  timesOrdered: TimesOrderedFilter;
};

export type RestaurantFailure =
  | "blank-name"
  | "duplicate-member"
  | "duplicate-name"
  | "invalid-menu-url"
  | "too-long"
  | "missing";

export type RestaurantAck = { ok: true; id: string } | { ok: false; reason: RestaurantFailure };

export function isRestaurantFailure(value: string): value is RestaurantFailure {
  switch (value) {
    case "blank-name":
    case "duplicate-member":
    case "duplicate-name":
    case "invalid-menu-url":
    case "too-long":
    case "missing":
      return true;
    default:
      return false;
  }
}

export function restaurantFailure(reason: RestaurantFailure): string {
  switch (reason) {
    case "blank-name":
      return "Add a restaurant name before saving.";
    case "duplicate-member":
      return "Each person needs a different name.";
    case "duplicate-name":
      return "A restaurant with that name is already saved.";
    case "invalid-menu-url":
      return "Menu URL must be a valid http or https link. Try starting with https://";
    case "too-long":
      return "Keep the restaurant name, note, cuisine, person, and order within the length limits.";
    case "missing":
      return "That restaurant is no longer here.";
    default: {
      const unreachable: never = reason;
      return unreachable;
    }
  }
}

export function prepareRestaurantWrite(
  input: RestaurantInput,
): { ok: true; restaurant: PreparedRestaurant } | { ok: false; reason: RestaurantFailure } {
  if (input.id !== null && !isUuid(input.id)) return { ok: false, reason: "missing" };
  const name = input.name.trim();
  if (name === "") return { ok: false, reason: "blank-name" };
  if (name.length > RESTAURANT_NAME_MAX) return { ok: false, reason: "too-long" };

  const notes = input.notes.trim();
  const cuisine = input.cuisine.trim();
  if (notes.length > RESTAURANT_NOTES_MAX || cuisine.length > RESTAURANT_CUISINE_MAX) {
    return { ok: false, reason: "too-long" };
  }
  const menuUrl = normalizeRestaurantMenuUrl(input.menuUrl);
  if (!menuUrl.ok) return menuUrl;
  if (menuUrl.url !== null && menuUrl.url.length > RESTAURANT_MENU_URL_MAX) {
    return { ok: false, reason: "too-long" };
  }
  const orders: PreparedOrder[] = [];
  const seen = new Set<string>();
  for (const order of input.orders) {
    const memberName = order.memberName.trim();
    if (memberName === "") continue;
    if (memberName.length > RESTAURANT_MEMBER_MAX || order.orderText.trim().length > RESTAURANT_ORDER_MAX) {
      return { ok: false, reason: "too-long" };
    }
    const memberKey = memberName.toLocaleLowerCase("en-US");
    if (seen.has(memberKey)) return { ok: false, reason: "duplicate-member" };
    seen.add(memberKey);
    if (order.id !== null && !isUuid(order.id)) return { ok: false, reason: "missing" };
    orders.push({
      id: input.id === null ? null : order.id,
      memberName,
      orderText: order.orderText.trim(),
      sortOrder: orders.length,
    });
  }

  return {
    ok: true,
    restaurant: {
      name,
      notes: notes === "" ? null : notes,
      cuisine: cuisine === "" ? null : cuisine,
      menuUrl: menuUrl.url,
      orders,
    },
  };
}

export type MenuUrlResult = { ok: true; url: string | null } | { ok: false; reason: "invalid-menu-url" };

export function normalizeRestaurantMenuUrl(raw: string): MenuUrlResult {
  const trimmed = raw.trim();
  if (trimmed === "") return { ok: true, url: null };
  const candidate = hasUrlScheme(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return { ok: false, reason: "invalid-menu-url" };
    }
    if (parsed.username !== "" || parsed.password !== "") {
      return { ok: false, reason: "invalid-menu-url" };
    }
    return { ok: true, url: parsed.href };
  } catch {
    return { ok: false, reason: "invalid-menu-url" };
  }
}

export function safeRestaurantMenuHref(menuUrl: string | null): string | null {
  if (menuUrl === null) return null;
  const normalized = normalizeRestaurantMenuUrl(menuUrl);
  if (!normalized.ok || normalized.url === null) return null;
  return normalized.url;
}

export function visibleRestaurants(
  restaurants: readonly Restaurant[],
  filters: RestaurantListFilters,
): Restaurant[] {
  const sorted = [...restaurants].sort((left, right) =>
    left.name.localeCompare(right.name, "en-US", { sensitivity: "base" }),
  );
  const needle = filters.query.trim().toLocaleLowerCase("en-US");
  return sorted.filter((restaurant) => {
    if (needle !== "" && !restaurantMatches(restaurant, needle)) return false;
    if (!matchesCuisine(restaurant, filters.cuisine)) return false;
    return matchesTimes(restaurant.timesOrdered, filters.timesOrdered);
  });
}

export function timesOrderedLabel(count: number): string {
  if (count === 1) return "Ordered 1 time";
  return `Ordered ${count} times`;
}

export function activeRestaurantFilterCount(filters: RestaurantListFilters): number {
  let count = 0;
  if (filters.cuisine !== null && filters.cuisine.trim() !== "") count += 1;
  if (filters.timesOrdered !== "any") count += 1;
  return count;
}

export function restaurantCuisineOptions(restaurants: readonly { cuisine: string | null }[]): string[] {
  const seen = new Map<string, string>();
  for (const restaurant of restaurants) {
    if (restaurant.cuisine === null) continue;
    const key = restaurant.cuisine.toLocaleLowerCase("en-US");
    if (!seen.has(key)) seen.set(key, restaurant.cuisine);
  }
  return [...seen.values()].sort((left, right) => left.localeCompare(right, "en-US", { sensitivity: "base" }));
}

export function parseCuisineRows(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const rows: { cuisine: string | null }[] = [];
  for (const row of value) {
    if (!isRecord(row)) continue;
    rows.push({ cuisine: readNotes(row.cuisine) });
  }
  return restaurantCuisineOptions(rows);
}

export function filledMemberNames(restaurant: Restaurant): string[] {
  return restaurant.orders.filter((order) => order.orderText.trim() !== "").map((order) => order.memberName);
}

export function parseRestaurant(value: unknown): Restaurant | null {
  if (!isRecord(value)) return null;
  const id = value.id;
  const name = value.name;
  if (typeof id !== "string" || !isUuid(id) || typeof name !== "string" || name.trim() === "") return null;
  const orders = parseOrders(value.restaurant_orders);
  if (!orders) return null;
  const timesOrdered = readCount(value.times_ordered);
  if (timesOrdered === null) return null;
  return {
    id,
    name: name.trim(),
    notes: readNotes(value.notes),
    cuisine: readNotes(value.cuisine),
    menuUrl: readMenuUrl(value.menu_url),
    timesOrdered,
    orders,
  };
}

export function parseRestaurants(value: unknown): Restaurant[] | null {
  if (!Array.isArray(value)) return null;
  const restaurants: Restaurant[] = [];
  for (const row of value) {
    const restaurant = parseRestaurant(row);
    if (!restaurant) return null;
    restaurants.push(restaurant);
  }
  return restaurants;
}

export function parseRestaurantAck(value: unknown): RestaurantAck | null {
  const record = rpcRecord(value);
  if (!record) return null;
  if (record.ok === true && typeof record.id === "string" && isUuid(record.id)) {
    return { ok: true, id: record.id };
  }
  if (record.ok === false && typeof record.reason === "string" && isRestaurantFailure(record.reason)) {
    return { ok: false, reason: record.reason };
  }
  return null;
}

function matchesCuisine(restaurant: Restaurant, cuisine: string | null): boolean {
  if (cuisine === null || cuisine.trim() === "") return true;
  if (restaurant.cuisine === null) return false;
  return restaurant.cuisine.toLocaleLowerCase("en-US") === cuisine.trim().toLocaleLowerCase("en-US");
}

function matchesTimes(count: number, filter: TimesOrderedFilter): boolean {
  switch (filter) {
    case "any":
      return true;
    case "0":
      return count === 0;
    case "1":
      return count >= 1;
    case "3":
      return count >= 3;
    case "5":
      return count >= 5;
    case "10":
      return count >= 10;
    default: {
      const unreachable: never = filter;
      return unreachable;
    }
  }
}

function restaurantMatches(restaurant: Restaurant, needle: string): boolean {
  if (restaurant.name.toLocaleLowerCase("en-US").includes(needle)) return true;
  if (restaurant.notes !== null && restaurant.notes.toLocaleLowerCase("en-US").includes(needle)) return true;
  if (restaurant.cuisine !== null && restaurant.cuisine.toLocaleLowerCase("en-US").includes(needle)) return true;
  return restaurant.orders.some(
    (order) =>
      order.memberName.toLocaleLowerCase("en-US").includes(needle) ||
      order.orderText.toLocaleLowerCase("en-US").includes(needle),
  );
}

function parseOrders(value: unknown): RestaurantOrder[] | null {
  if (!Array.isArray(value)) return null;
  const orders: RestaurantOrder[] = [];
  for (const row of value) {
    const order = parseOrder(row);
    if (!order) return null;
    orders.push(order);
  }
  orders.sort((left, right) => left.sortOrder - right.sortOrder || left.id.localeCompare(right.id));
  return orders;
}

function parseOrder(value: unknown): RestaurantOrder | null {
  if (!isRecord(value)) return null;
  const id = value.id;
  const memberName = value.member_name;
  const orderText = value.order_text;
  const sortOrder = value.sort_order;
  if (typeof id !== "string" || !isUuid(id)) return null;
  if (typeof memberName !== "string" || memberName.trim() === "") return null;
  if (typeof orderText !== "string") return null;
  if (typeof sortOrder !== "number" || !Number.isInteger(sortOrder)) return null;
  return {
    id,
    memberName: memberName.trim(),
    orderText,
    sortOrder,
  };
}

function readNotes(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const notes = value.trim();
  return notes === "" ? null : notes;
}

function readMenuUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed === "") return null;
  const normalized = normalizeRestaurantMenuUrl(trimmed);
  if (!normalized.ok || normalized.url === null) return null;
  return normalized.url;
}

function hasUrlScheme(value: string): boolean {
  return /^[a-zA-Z][a-zA-Z\d+.-]*:\/\//.test(value);
}

function readCount(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) return null;
  return value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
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
