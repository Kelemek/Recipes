import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import {
  DEFAULT_ORDER_MEMBERS,
  activeRestaurantFilterCount,
  filledMemberNames,
  parseCuisineRows,
  parseRestaurant,
  parseRestaurantAck,
  parseRestaurants,
  normalizeRestaurantMenuUrl,
  prepareRestaurantWrite,
  restaurantCuisineOptions,
  restaurantFailure,
  safeRestaurantMenuHref,
  timesOrderedLabel,
  visibleRestaurants,
  type Restaurant,
  type RestaurantListFilters,
} from "@/domain/restaurants";

const DAD = "7b0e6b4a-6d2e-4d1a-9c1a-2f5c8a1b0d11";
const MOM = "7b0e6b4a-6d2e-4d1a-9c1a-2f5c8a1b0d12";
const PLACE = "7b0e6b4a-6d2e-4d1a-9c1a-2f5c8a1b0d13";
const OTHER = "7b0e6b4a-6d2e-4d1a-9c1a-2f5c8a1b0d14";

function place(
  name: string,
  id: string,
  orders: Restaurant["orders"],
  notes: string | null = null,
  cuisine: string | null = null,
  timesOrdered = 0,
  menuUrl: string | null = null,
): Restaurant {
  return { id, name, notes, cuisine, menuUrl, timesOrdered, orders };
}

function filters(
  query: string,
  cuisine: string | null = null,
  timesOrdered: RestaurantListFilters["timesOrdered"] = "any",
): RestaurantListFilters {
  return { query, cuisine, timesOrdered };
}

describe("restaurant search", () => {
  const restaurants = [
    place("Zebra", OTHER, [{ id: MOM, memberName: "Mom", orderText: "soup", sortOrder: 0 }], null, "American", 2),
    place(
      "Arby's",
      PLACE,
      [
        { id: MOM, memberName: "Mom", orderText: "potato cakes", sortOrder: 1 },
        { id: DAD, memberName: "Dad", orderText: "Angus cheesesteak", sortOrder: 0 },
      ],
      "On Division",
      "American",
      0,
    ),
  ];

  test("sorts places by name and filters name, notes, person, order text, and cuisine", () => {
    expect(visibleRestaurants(restaurants, filters("")).map((restaurant) => restaurant.name)).toEqual(["Arby's", "Zebra"]);
    expect(visibleRestaurants(restaurants, filters("  ARBY ")).map((restaurant) => restaurant.name)).toEqual(["Arby's"]);
    expect(visibleRestaurants(restaurants, filters("division")).map((restaurant) => restaurant.name)).toEqual(["Arby's"]);
    expect(visibleRestaurants(restaurants, filters("cheesesteak")).map((restaurant) => restaurant.name)).toEqual(["Arby's"]);
    expect(visibleRestaurants(restaurants, filters("dad")).map((restaurant) => restaurant.name)).toEqual(["Arby's"]);
    expect(visibleRestaurants(restaurants, filters("american")).map((restaurant) => restaurant.name)).toEqual([
      "Arby's",
      "Zebra",
    ]);
    expect(visibleRestaurants(restaurants, filters("gyro"))).toEqual([]);
    expect(restaurants.map((restaurant) => restaurant.name)).toEqual(["Zebra", "Arby's"]);
  });

  test("filters by cuisine and how many times the place has been ordered", () => {
    const mexican = place("Chipotle", PLACE, [], null, "Mexican", 4);
    const list = [mexican, restaurants[0]];
    expect(visibleRestaurants(list, filters("", "Mexican")).map((restaurant) => restaurant.name)).toEqual(["Chipotle"]);
    expect(visibleRestaurants(list, filters("", null, "0")).map((restaurant) => restaurant.name)).toEqual([]);
    expect(visibleRestaurants(list, filters("", null, "1")).map((restaurant) => restaurant.name)).toEqual([
      "Chipotle",
      "Zebra",
    ]);
    expect(visibleRestaurants(list, filters("", null, "3")).map((restaurant) => restaurant.name)).toEqual(["Chipotle"]);
    expect(activeRestaurantFilterCount(filters("", "Mexican", "3"))).toBe(2);
    expect(activeRestaurantFilterCount(filters("arby"))).toBe(0);
    expect(timesOrderedLabel(0)).toBe("Ordered 0 times");
    expect(timesOrderedLabel(1)).toBe("Ordered 1 time");
    expect(timesOrderedLabel(4)).toBe("Ordered 4 times");
    expect(restaurantCuisineOptions(list)).toEqual(["American", "Mexican"]);
    expect(parseCuisineRows([{ cuisine: "  Mexican " }, { cuisine: "" }, { cuisine: null }])).toEqual(["Mexican"]);
  });

  test("lists people who have an order", () => {
    const restaurant = place("DQ", PLACE, [
      { id: DAD, memberName: "Dad", orderText: "   ", sortOrder: 0 },
      { id: MOM, memberName: "Mom", orderText: "cone", sortOrder: 1 },
    ]);
    expect(filledMemberNames(restaurant)).toEqual(["Mom"]);
  });
});

describe("prepare restaurant write", () => {
  test("trims fields, drops blank people, and keeps row order", () => {
    const prepared = prepareRestaurantWrite({
      id: PLACE,
      name: "  Culver's  ",
      notes: "  ",
      cuisine: "  American ",
      menuUrl: "  ",
      orders: [
        { id: DAD, memberName: " Dad ", orderText: "  pork loin  " },
        { id: null, memberName: "   ", orderText: "skip me" },
        { id: MOM, memberName: "Mom", orderText: "" },
      ],
    });
    expect(prepared).toEqual({
      ok: true,
      restaurant: {
        name: "Culver's",
        notes: null,
        cuisine: "American",
        menuUrl: null,
        orders: [
          { id: DAD, memberName: "Dad", orderText: "pork loin", sortOrder: 0 },
          { id: MOM, memberName: "Mom", orderText: "", sortOrder: 1 },
        ],
      },
    });
  });

  test("rejects a blank name and people who share a name", () => {
    expect(prepareRestaurantWrite({ id: null, name: "  ", notes: "", cuisine: "", menuUrl: "", orders: [] })).toEqual({
      ok: false,
      reason: "blank-name",
    });
    expect(
      prepareRestaurantWrite({
        id: null,
        name: "New",
        notes: "note",
        cuisine: "",
        menuUrl: "",
        orders: [
          { id: DAD, memberName: "Dad", orderText: "a" },
          { id: null, memberName: " dad ", orderText: "b" },
        ],
      }),
    ).toEqual({ ok: false, reason: "duplicate-member" });
    expect(restaurantFailure("blank-name")).toMatch(/name/);
    expect(restaurantFailure("duplicate-name")).toMatch(/already saved/);
    expect(restaurantFailure("invalid-menu-url")).toMatch(/https/);
  });

  test("starts a new place without existing order ids", () => {
    const prepared = prepareRestaurantWrite({
      id: null,
      name: "New",
      notes: "Window side",
      cuisine: "   ",
      menuUrl: "",
      orders: [{ id: DAD, memberName: "Dad", orderText: "tea" }],
    });
    expect(prepared.ok).toBe(true);
    if (!prepared.ok) return;
    expect(prepared.restaurant.notes).toBe("Window side");
    expect(prepared.restaurant.cuisine).toBeNull();
    expect(prepared.restaurant.orders[0]?.id).toBeNull();
  });

  test("rejects a name that is too long", () => {
    expect(
      prepareRestaurantWrite({
        id: null,
        name: "a".repeat(81),
        notes: "",
        cuisine: "",
        menuUrl: "",
        orders: [],
      }),
    ).toEqual({ ok: false, reason: "too-long" });
    expect(restaurantFailure("too-long")).toMatch(/length limits/);
  });

  test("rejects an id that is not a uuid", () => {
    expect(prepareRestaurantWrite({ id: "nope", name: "New", notes: "", cuisine: "", menuUrl: "", orders: [] })).toEqual({
      ok: false,
      reason: "missing",
    });
  });

  test("normalizes menu URLs and rejects unsafe schemes", () => {
    expect(normalizeRestaurantMenuUrl("")).toEqual({ ok: true, url: null });
    expect(normalizeRestaurantMenuUrl("  culvers.com/menu  ")).toEqual({
      ok: true,
      url: "https://culvers.com/menu",
    });
    expect(normalizeRestaurantMenuUrl("https://example.com/menu.pdf")).toEqual({
      ok: true,
      url: "https://example.com/menu.pdf",
    });
    expect(normalizeRestaurantMenuUrl("http://localhost:3000/menu")).toEqual({
      ok: true,
      url: "http://localhost:3000/menu",
    });
    expect(normalizeRestaurantMenuUrl("javascript:alert(1)")).toEqual({ ok: false, reason: "invalid-menu-url" });
    expect(normalizeRestaurantMenuUrl("ftp://files.example/menu")).toEqual({ ok: false, reason: "invalid-menu-url" });
    expect(prepareRestaurantWrite({ id: null, name: "New", notes: "", cuisine: "", menuUrl: "not a url!!!", orders: [] })).toEqual({
      ok: false,
      reason: "invalid-menu-url",
    });
    expect(
      prepareRestaurantWrite({
        id: null,
        name: "New",
        notes: "",
        cuisine: "",
        menuUrl: "menu.example.com",
        orders: [],
      }).ok,
    ).toBe(true);
  });
});

describe("restaurant parsers", () => {
  test("reads a place and sorts its orders", () => {
    const restaurant = parseRestaurant({
      id: PLACE,
      name: "  Arby's ",
      notes: "  ",
      cuisine: " American ",
      menu_url: " https://arbys.com/menu ",
      times_ordered: 2,
      restaurant_orders: [
        { id: MOM, member_name: "Mom", order_text: "cakes", sort_order: 2 },
        { id: DAD, member_name: "Dad", order_text: "", sort_order: 0 },
      ],
    });
    expect(restaurant).toEqual({
      id: PLACE,
      name: "Arby's",
      notes: null,
      cuisine: "American",
      menuUrl: "https://arbys.com/menu",
      timesOrdered: 2,
      orders: [
        { id: DAD, memberName: "Dad", orderText: "", sortOrder: 0 },
        { id: MOM, memberName: "Mom", orderText: "cakes", sortOrder: 2 },
      ],
    });
    expect(parseRestaurants([restaurant && { id: "bad" }])).toBeNull();
    expect(parseRestaurant({ id: PLACE, name: "Arby's", times_ordered: 0, restaurant_orders: {} })).toBeNull();
    expect(parseRestaurant({ id: PLACE, name: "Arby's", cuisine: null, restaurant_orders: [] })).toBeNull();
    expect(safeRestaurantMenuHref("https://example.com/menu")).toBe("https://example.com/menu");
    expect(safeRestaurantMenuHref("javascript:evil()")).toBeNull();
    expect(parseRestaurant({ id: PLACE, name: "Arby's", menu_url: "javascript:evil()", times_ordered: 0, restaurant_orders: [] }))
      .toMatchObject({ menuUrl: null });
  });

  test("reads a save acknowledgement", () => {
    expect(parseRestaurantAck({ ok: true, id: PLACE })).toEqual({ ok: true, id: PLACE });
    expect(parseRestaurantAck(JSON.stringify({ ok: false, reason: "duplicate-name" }))).toEqual({
      ok: false,
      reason: "duplicate-name",
    });
    expect(parseRestaurantAck({ ok: true })).toBeNull();
    expect(parseRestaurantAck({ ok: false, reason: "nope" })).toBeNull();
  });
});

describe("restaurant migration", () => {
  test("documents the live tables without deleting rows", () => {
    const sql = readFileSync(
      path.join(process.cwd(), "supabase/migrations/20261218030000_restaurants.sql"),
      "utf8",
    );
    expect(sql).toMatch(/create table if not exists public\.restaurants/);
    expect(sql).toMatch(/create table if not exists public\.restaurant_orders/);
    expect(sql).toMatch(/unique \(name\)/);
    expect(sql).toMatch(/unique \(restaurant_id, member_name\)/);
    expect(sql).toMatch(/on delete cascade/);
    expect(sql).toMatch(/enable row level security/);
    expect(sql).toMatch(/revoke all on table public\.restaurants from anon/);
    expect(sql).toMatch(/revoke all on table public\.restaurant_orders from anon/);
    expect(sql).toMatch(/function public\.save_restaurant/);
    expect(sql).toMatch(/function public\.delete_restaurant/);
    expect(sql.toLowerCase()).not.toMatch(/drop table/);
    expect(sql.toLowerCase()).not.toMatch(/truncate table/);
    expect(sql).not.toMatch(/Arby's/);
    expect(DEFAULT_ORDER_MEMBERS).toEqual(["Dad", "Mom", "Corey", "Taylor"]);
  });

  test("adds cuisine and the order count without wiping existing rows", () => {
    const sql = readFileSync(
      path.join(process.cwd(), "supabase/migrations/20261218040000_restaurant_cuisine_counts.sql"),
      "utf8",
    );
    expect(sql).toMatch(/add column if not exists cuisine text/);
    expect(sql).toMatch(/add column if not exists times_ordered integer not null default 0/);
    expect(sql).toMatch(/and restaurant\.cuisine is null/);
    expect(sql).toMatch(/function public\.mark_restaurant_ordered/);
    expect(sql).toMatch(/p_cuisine text/);
    expect(sql.toLowerCase()).not.toMatch(/drop table/);
    expect(sql.toLowerCase()).not.toMatch(/truncate table/);
    expect(sql).not.toMatch(/times_ordered\s*=\s*[1-9]/);
  });

  test("adds menu_url and extends save_restaurant", () => {
    const sql = readFileSync(
      path.join(process.cwd(), "supabase/migrations/20261218060000_restaurant_menu_url.sql"),
      "utf8",
    );
    expect(sql).toMatch(/add column if not exists menu_url text/);
    expect(sql).toMatch(/restaurants_menu_url_check/);
    expect(sql).toMatch(/p_menu_url text/);
    expect(sql).toMatch(/invalid-menu-url/);
    expect(sql.toLowerCase()).not.toMatch(/drop table/);
  });
});
