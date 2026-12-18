import { isUuid } from "@/domain/recipes";

export const DEFAULT_ORDER_MEMBERS = ["Dad", "Mom", "Corey", "Taylor"] as const;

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
  orders: PreparedOrder[];
};

export type RestaurantFailure = "blank-name" | "duplicate-member" | "duplicate-name" | "missing";

export type RestaurantAck = { ok: true; id: string } | { ok: false; reason: RestaurantFailure };

export function isRestaurantFailure(value: string): value is RestaurantFailure {
  switch (value) {
    case "blank-name":
    case "duplicate-member":
    case "duplicate-name":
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

  const notes = input.notes.trim();
  const orders: PreparedOrder[] = [];
  const seen = new Set<string>();
  for (const order of input.orders) {
    const memberName = order.memberName.trim();
    if (memberName === "") continue;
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
      orders,
    },
  };
}

export function visibleRestaurants(restaurants: readonly Restaurant[], query: string): Restaurant[] {
  const sorted = [...restaurants].sort((left, right) =>
    left.name.localeCompare(right.name, "en-US", { sensitivity: "base" }),
  );
  const needle = query.trim().toLocaleLowerCase("en-US");
  if (needle === "") return sorted;
  return sorted.filter((restaurant) => restaurantMatches(restaurant, needle));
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
  return {
    id,
    name: name.trim(),
    notes: readNotes(value.notes),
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

function restaurantMatches(restaurant: Restaurant, needle: string): boolean {
  if (restaurant.name.toLocaleLowerCase("en-US").includes(needle)) return true;
  if (restaurant.notes !== null && restaurant.notes.toLocaleLowerCase("en-US").includes(needle)) return true;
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
