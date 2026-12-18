import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import {
  applyGroceryOrder,
  cleanGroceryName,
  groceryFailure,
  groceryHistoryFromRows,
  groceryNamesFromRows,
  groceryRequesterDisplay,
  grocerySuggestionsFromRows,
  groceryUpcAfterNameEdit,
  parseGroceryAck,
  parseGroceryItem,
  parseGroceryItems,
  parseGroceryOrder,
  planGroceryOrder,
  setGroceryHeld,
  suggestGroceryNames,
  withGroceryName,
  withoutGroceryItem,
  type GroceryItem,
  type GroceryList,
} from "@/domain/grocery";

const openList: GroceryList = { id: "list-open", status: "open" };
const closedList: GroceryList = { id: "list-old", status: "closed" };

function item(partial: Pick<GroceryItem, "id" | "name"> & Partial<GroceryItem>): GroceryItem {
  return {
    id: partial.id,
    listId: partial.listId ?? openList.id,
    name: partial.name,
    upc: partial.upc ?? null,
    held: partial.held ?? false,
    requestedBy: partial.requestedBy ?? "user-1",
    requestedLabel: partial.requestedLabel ?? "mark@example.com",
  };
}

describe("cleanGroceryName", () => {
  test("trims a name and rejects a blank or a long one", () => {
    expect(cleanGroceryName("  oat milk  ")).toEqual({ ok: true, name: "oat milk" });
    expect(cleanGroceryName("   ")).toEqual({ ok: false, reason: "blank" });
    expect(cleanGroceryName("a".repeat(201))).toEqual({ ok: false, reason: "long" });
    expect(groceryFailure("blank")).toMatch(/name/);
    expect(groceryFailure("long")).toMatch(/200/);
    expect(groceryFailure("empty")).toMatch(/ordered/);
    expect(groceryFailure("no-list")).toMatch(/open/);
    expect(groceryFailure("missing")).toMatch(/open list/);
    expect(groceryFailure("upc")).toMatch(/barcode/i);
    expect(parseGroceryAck({ ok: false, reason: "upc" })).toEqual({ ok: false, reason: "upc" });
  });
});

describe("suggestGroceryNames", () => {
  test("dedupes case-insensitively and matches a prefix", () => {
    expect(suggestGroceryNames([" Milk ", "milk", "Eggs", ""], "mi")).toEqual(["Milk"]);
    expect(suggestGroceryNames(["Milk", "Eggs", "Bread"], "", 2)).toEqual(["Milk", "Eggs"]);
    expect(suggestGroceryNames(["Milk"], "zz")).toEqual([]);
    expect(groceryRequesterDisplay("  Mark@Example.com ")).toBe("Mark");
    expect(groceryRequesterDisplay("Ada")).toBe("Ada");
    expect(groceryRequesterDisplay("  ")).toBeNull();
    expect(groceryRequesterDisplay(null)).toBeNull();
  });
});

describe("hold in place", () => {
  test("grays by flag without moving or renaming the row", () => {
    const rows = [item({ id: "a", name: "Milk" }), item({ id: "b", name: "Eggs" })];
    const held = setGroceryHeld(rows, "a", true);
    expect(held.ok).toBe(true);
    if (!held.ok) return;
    expect(held.items.map((row) => row.id)).toEqual(["a", "b"]);
    expect(held.items[0]).toMatchObject({ id: "a", name: "Milk", held: true, listId: openList.id });
    expect(held.items[1]?.held).toBe(false);
    const restored = setGroceryHeld(held.items, "a", false);
    expect(restored.ok).toBe(true);
    if (!restored.ok) return;
    expect(restored.items[0]?.held).toBe(false);
    expect(restored.items.map((row) => row.id)).toEqual(["a", "b"]);
    expect(setGroceryHeld(rows, "missing", true)).toEqual({ ok: false, reason: "missing" });
  });

  test("renames and deletes without a notes field", () => {
    const rows = [item({ id: "a", name: "Milk" })];
    const renamed = withGroceryName(rows, "a", " Oat milk ");
    expect(renamed.ok).toBe(true);
    if (!renamed.ok) return;
    expect(renamed.items[0]).toMatchObject({ name: "Oat milk", held: false });
    expect(renamed.items[0]).not.toHaveProperty("notes");
    expect(withGroceryName(rows, "a", " ")).toEqual({ ok: false, reason: "blank" });
    const removed = withoutGroceryItem(rows, "a");
    expect(removed).toEqual({ ok: true, items: [] });
  });
});

describe("order grocery list", () => {
  test("keeps purchased rows on the closed list and moves held rows onto a new active list", () => {
    const items = [
      item({ id: "milk", name: "Milk", upc: "11111111" }),
      item({ id: "soap", name: "Soap", held: true, requestedLabel: "ada@example.com", upc: "0012000161152" }),
      item({ id: "old", name: "Rice", listId: closedList.id }),
    ];
    const planned = planGroceryOrder(openList, items);
    expect(planned.ok).toBe(true);
    if (!planned.ok) return;
    expect(planned.carried.map((row) => row.name)).toEqual(["Soap"]);

    const ordered = applyGroceryOrder([closedList, openList], items, "list-next", ["soap-next"]);
    expect(ordered.ok).toBe(true);
    if (!ordered.ok) return;
    expect(ordered.snapshot.lists).toEqual([
      closedList,
      { id: openList.id, status: "closed" },
      { id: "list-next", status: "open" },
    ]);
    expect(ordered.snapshot.items.map((row) => [row.id, row.listId, row.held, row.name])).toEqual([
      ["milk", openList.id, false, "Milk"],
      ["old", closedList.id, false, "Rice"],
      ["soap-next", "list-next", false, "Soap"],
    ]);
    expect(ordered.snapshot.items.find((row) => row.id === "soap-next")?.requestedLabel).toBe("ada@example.com");
    expect(ordered.snapshot.items.find((row) => row.id === "soap-next")?.upc).toBe("0012000161152");
    expect(ordered.snapshot.items.find((row) => row.id === "milk")?.upc).toBe("11111111");
    expect(ordered.snapshot.items.some((row) => row.id === "soap")).toBe(false);
  });

  test("does not open a new list when nothing was held", () => {
    const items = [item({ id: "milk", name: "Milk" }), item({ id: "eggs", name: "Eggs" })];
    const ordered = applyGroceryOrder([openList], items, "list-next", []);
    expect(ordered.ok).toBe(true);
    if (!ordered.ok) return;
    expect(ordered.snapshot.lists).toEqual([{ id: openList.id, status: "closed" }]);
    expect(ordered.snapshot.items.map((row) => row.id)).toEqual(["milk", "eggs"]);
    expect(ordered.snapshot.lists.some((list) => list.status === "open")).toBe(false);
  });

  test("moves every row when all of them are held", () => {
    const items = [item({ id: "soap", name: "Soap", held: true })];
    const ordered = applyGroceryOrder([openList], items, "list-next", ["soap-next"]);
    expect(ordered.ok).toBe(true);
    if (!ordered.ok) return;
    expect(ordered.snapshot.items).toEqual([
      {
        id: "soap-next",
        listId: "list-next",
        name: "Soap",
        upc: null,
        held: false,
        requestedBy: "user-1",
        requestedLabel: "mark@example.com",
      },
    ]);
    expect(ordered.snapshot.lists.find((list) => list.id === openList.id)?.status).toBe("closed");
  });

  test("leaves an empty open list alone and refuses when there is no list", () => {
    expect(applyGroceryOrder([openList], [], "list-next", [])).toEqual({ ok: false, reason: "empty" });
    expect(planGroceryOrder(null, [])).toEqual({ ok: false, reason: "no-list" });
    expect(applyGroceryOrder([closedList], [item({ id: "a", name: "Milk" })], "list-next", [])).toEqual({
      ok: false,
      reason: "no-list",
    });
  });
});

describe("grocery parsers", () => {
  test("reads an item and an order payload", () => {
    expect(
      parseGroceryItem({
        id: "a",
        list_id: "list-open",
        name: " Milk ",
        held: true,
        requested_by: "user-1",
        requested_label: " Mark ",
        notes: "nope",
      }),
    ).toEqual({
      id: "a",
      listId: "list-open",
      name: "Milk",
      upc: null,
      held: true,
      requestedBy: "user-1",
      requestedLabel: "Mark",
    });
    expect(parseGroceryItem({ id: "a", list_id: "list-open", name: "Milk", held: "true" })).toBeNull();
    expect(parseGroceryItems([{ id: "a", list_id: "list-open", name: " ", held: false }])).toBeNull();
    expect(groceryNamesFromRows([{ name: "Milk" }, { name: 4 }, null])).toEqual(["Milk"]);
    expect(parseGroceryAck({ ok: true, id: "a" })).toEqual({ ok: true, id: "a" });
    expect(parseGroceryAck('{"ok":false,"reason":"blank"}')).toEqual({ ok: false, reason: "blank" });
    expect(parseGroceryOrder({ ok: true, nextListId: null })).toEqual({ ok: true, nextListId: null });
    expect(parseGroceryOrder({ ok: true, nextListId: "list-next" })).toEqual({
      ok: true,
      nextListId: "list-next",
    });
    expect(parseGroceryOrder({ ok: false, reason: "empty" })).toEqual({ ok: false, reason: "empty" });
    expect(parseGroceryAck({ ok: true })).toBeNull();
    expect(
      parseGroceryItem({
        id: "a",
        list_id: "list-open",
        name: "Milk",
        held: false,
        upc: "0123-4567-8905",
      })?.upc,
    ).toBe("012345678905");
    expect(
      parseGroceryItem({
        id: "a",
        list_id: "list-open",
        name: "Milk",
        held: false,
        upc: "123456789",
      })?.upc,
    ).toBeNull();
  });
});

describe("grocery barcode history", () => {
  const history = [
    { name: "Oat milk", upc: "012345678905" as string | null },
    { name: "Bananas", upc: null },
  ];

  test("keeps the newest code for a name and skips a code that is not a product barcode", () => {
    expect(
      groceryHistoryFromRows([
        { name: "Milk", upc: "0123-4567-8905" },
        { name: "Eggs", upc: "bad" },
        { upc: "12345678" },
        null,
      ]),
    ).toEqual([
      { name: "Milk", upc: "012345678905" },
      { name: "Eggs", upc: null },
    ]);
    expect(
      grocerySuggestionsFromRows([
        { name: "Oat milk", upc: null },
        { name: "oat milk", upc: "012345678905" },
        { name: "Oat milk", upc: "111111111111" },
        { name: "Eggs", upc: "123456789" },
        { name: "Eggs", upc: "12345678" },
      ]),
    ).toEqual([
      { name: "Oat milk", upc: "012345678905" },
      { name: "Eggs", upc: "12345678" },
    ]);
  });

  test("keeps a scanned code while the name is edited, and carries history when that name is chosen", () => {
    expect(
      groceryUpcAfterNameEdit({
        nextName: "Oat milk extra",
        upc: "0012000161152",
        source: "scan",
        suggestions: history,
      }),
    ).toEqual({ upc: "0012000161152", source: "scan" });
    expect(
      groceryUpcAfterNameEdit({
        nextName: "Oat milk ",
        upc: "0012000161152",
        source: "scan",
        suggestions: history,
      }),
    ).toEqual({ upc: "0012000161152", source: "scan" });
    expect(
      groceryUpcAfterNameEdit({
        nextName: "   ",
        upc: "0012000161152",
        source: "scan",
        suggestions: history,
      }),
    ).toEqual({ upc: null, source: "none" });
    expect(
      groceryUpcAfterNameEdit({
        nextName: "oat milk",
        upc: "0012000161152",
        source: "scan",
        suggestions: history,
      }),
    ).toEqual({ upc: "012345678905", source: "history" });
    expect(
      groceryUpcAfterNameEdit({
        nextName: "oat",
        upc: "012345678905",
        source: "history",
        suggestions: history,
      }),
    ).toEqual({ upc: null, source: "none" });
    expect(
      groceryUpcAfterNameEdit({
        nextName: "Bananas",
        upc: "012345678905",
        source: "history",
        suggestions: history,
      }),
    ).toEqual({ upc: null, source: "none" });
  });
});

describe("grocery migration", () => {
  test("holds items in place and moves them on Ordered", () => {
    const sql = readFileSync(
      path.join(process.cwd(), "supabase/migrations/20261217200000_grocery_list.sql"),
      "utf8",
    );
    expect(sql).not.toMatch(/grocery_held_items/);
    expect(sql).toMatch(/held boolean not null default false/);
    expect(sql).toMatch(/where status = 'open'/);
    expect(sql).toMatch(/enable row level security/);
    expect(sql).toMatch(/to authenticated/);
    expect(sql).toMatch(/revoke all on table public\.grocery_lists from anon/);
    const orderStart = sql.indexOf("function public.order_grocery_list");
    const orderEnd = sql.indexOf("comment on function public.order_grocery_list");
    const orderSql = sql.slice(orderStart, orderEnd);
    const heldCheck = orderSql.indexOf("v_held = 0");
    const carry = orderSql.indexOf("select v_next, name, false, requested_by, requested_label, created_at");
    const removeHeld = orderSql.indexOf("delete from public.grocery_list_items");
    expect(heldCheck).toBeGreaterThan(-1);
    expect(carry).toBeGreaterThan(heldCheck);
    expect(removeHeld).toBeGreaterThan(carry);
    expect(orderSql).toMatch(/and held = true/);
    expect(orderSql).toMatch(/reason', 'empty'/);
    expect(sql).toMatch(/function public\.add_grocery_item/);
  });

  test("stores a nullable product code and carries it when held items roll over", () => {
    const sql = readFileSync(
      path.join(process.cwd(), "supabase/migrations/20261218050000_grocery_item_upc.sql"),
      "utf8",
    );
    expect(sql).toContain("add column if not exists upc text");
    expect(sql).toContain("check (upc is null or upc ~ '^([0-9]{6,8}|[0-9]{12,14})$')");
    expect(sql).toContain("drop function if exists public.add_grocery_item(text, text);");
    expect(sql).toContain("p_upc text default null");
    expect(sql).toContain("select v_next, name, false, requested_by, requested_label, created_at, upc");
    expect(sql).toContain("grant execute on function public.add_grocery_item(text, text, text) to authenticated");
  });
});
