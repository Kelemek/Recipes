import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import {
  DEFAULT_ORDER_MEMBERS,
  filledMemberNames,
  parseRestaurant,
  parseRestaurantAck,
  parseRestaurants,
  prepareRestaurantWrite,
  restaurantFailure,
  visibleRestaurants,
  type Restaurant,
} from "@/domain/restaurants";

const DAD = "7b0e6b4a-6d2e-4d1a-9c1a-2f5c8a1b0d11";
const MOM = "7b0e6b4a-6d2e-4d1a-9c1a-2f5c8a1b0d12";
const PLACE = "7b0e6b4a-6d2e-4d1a-9c1a-2f5c8a1b0d13";
const OTHER = "7b0e6b4a-6d2e-4d1a-9c1a-2f5c8a1b0d14";

function place(name: string, id: string, orders: Restaurant["orders"], notes: string | null = null): Restaurant {
  return { id, name, notes, orders };
}

describe("restaurant search", () => {
  const restaurants = [
    place("Zebra", OTHER, [{ id: MOM, memberName: "Mom", orderText: "soup", sortOrder: 0 }]),
    place(
      "Arby's",
      PLACE,
      [
        { id: MOM, memberName: "Mom", orderText: "potato cakes", sortOrder: 1 },
        { id: DAD, memberName: "Dad", orderText: "Angus cheesesteak", sortOrder: 0 },
      ],
      "On Division",
    ),
  ];

  test("sorts places by name and filters name, notes, person, and order text", () => {
    expect(visibleRestaurants(restaurants, "").map((restaurant) => restaurant.name)).toEqual(["Arby's", "Zebra"]);
    expect(visibleRestaurants(restaurants, "  ARBY ").map((restaurant) => restaurant.name)).toEqual(["Arby's"]);
    expect(visibleRestaurants(restaurants, "division").map((restaurant) => restaurant.name)).toEqual(["Arby's"]);
    expect(visibleRestaurants(restaurants, "cheesesteak").map((restaurant) => restaurant.name)).toEqual(["Arby's"]);
    expect(visibleRestaurants(restaurants, "dad").map((restaurant) => restaurant.name)).toEqual(["Arby's"]);
    expect(visibleRestaurants(restaurants, "gyro")).toEqual([]);
    expect(restaurants.map((restaurant) => restaurant.name)).toEqual(["Zebra", "Arby's"]);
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
        orders: [
          { id: DAD, memberName: "Dad", orderText: "pork loin", sortOrder: 0 },
          { id: MOM, memberName: "Mom", orderText: "", sortOrder: 1 },
        ],
      },
    });
  });

  test("rejects a blank name and people who share a name", () => {
    expect(prepareRestaurantWrite({ id: null, name: "  ", notes: "", orders: [] })).toEqual({
      ok: false,
      reason: "blank-name",
    });
    expect(
      prepareRestaurantWrite({
        id: null,
        name: "New",
        notes: "note",
        orders: [
          { id: DAD, memberName: "Dad", orderText: "a" },
          { id: null, memberName: " dad ", orderText: "b" },
        ],
      }),
    ).toEqual({ ok: false, reason: "duplicate-member" });
    expect(restaurantFailure("blank-name")).toMatch(/name/);
    expect(restaurantFailure("duplicate-name")).toMatch(/already saved/);
  });

  test("starts a new place without existing order ids", () => {
    const prepared = prepareRestaurantWrite({
      id: null,
      name: "New",
      notes: "Window side",
      orders: [{ id: DAD, memberName: "Dad", orderText: "tea" }],
    });
    expect(prepared.ok).toBe(true);
    if (!prepared.ok) return;
    expect(prepared.restaurant.notes).toBe("Window side");
    expect(prepared.restaurant.orders[0]?.id).toBeNull();
  });

  test("rejects an id that is not a uuid", () => {
    expect(prepareRestaurantWrite({ id: "nope", name: "New", notes: "", orders: [] })).toEqual({
      ok: false,
      reason: "missing",
    });
  });
});

describe("restaurant parsers", () => {
  test("reads a place and sorts its orders", () => {
    const restaurant = parseRestaurant({
      id: PLACE,
      name: "  Arby's ",
      notes: "  ",
      restaurant_orders: [
        { id: MOM, member_name: "Mom", order_text: "cakes", sort_order: 2 },
        { id: DAD, member_name: "Dad", order_text: "", sort_order: 0 },
      ],
    });
    expect(restaurant).toEqual({
      id: PLACE,
      name: "Arby's",
      notes: null,
      orders: [
        { id: DAD, memberName: "Dad", orderText: "", sortOrder: 0 },
        { id: MOM, memberName: "Mom", orderText: "cakes", sortOrder: 2 },
      ],
    });
    expect(parseRestaurants([restaurant && { id: "bad" }])).toBeNull();
    expect(parseRestaurant({ id: PLACE, name: "Arby's", restaurant_orders: {} })).toBeNull();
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
});
