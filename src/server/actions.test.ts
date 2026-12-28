import { beforeEach, describe, expect, test, vi } from "vitest";
import { KITCHEN_WRITE_ERROR } from "@/server/kitchen-error";
import {
  addGroceryItem,
  addRecipeToPlan,
  deleteGroceryItem,
  deleteRestaurant,
  editEntry,
  holdGroceryItem,
  markRestaurantOrdered,
  moveEntry,
  orderGroceryList,
  placeNote,
  placeRecipe,
  removeEntry,
  renameGroceryItem,
  saveRestaurant,
  searchRecipes,
  setWeekStartsOn,
  signOut,
  unholdGroceryItem,
  verifyLoginCode,
} from "@/server/actions";

const RECIPE_ID = "7b0e6b4a-6d2e-4d1a-9c1a-2f5c8a1b0d11";
const MEAL_ID = "7b0e6b4a-6d2e-4d1a-9c1a-2f5c8a1b0d12";
const ITEM_ID = "7b0e6b4a-6d2e-4d1a-9c1a-2f5c8a1b0d13";
const PLACE_ID = "7b0e6b4a-6d2e-4d1a-9c1a-2f5c8a1b0d14";

const session = vi.hoisted(() => ({
  currentUserId: vi.fn(async () => "user-1" as string | null),
}));

const queries = vi.hoisted(() => ({
  searchRecipeCards: vi.fn(async () => [{ id: RECIPE_ID, title: "Soup" }]),
  getOpenGroceryList: vi.fn(async (): Promise<{ id: string; status: "open" } | null> => ({
    id: "list-1",
    status: "open",
  })),
  listGroceryItems: vi.fn(async () => [
    {
      id: ITEM_ID,
      listId: "list-1",
      name: "Milk",
      upc: null,
      held: false,
      requestedBy: null,
      requestedLabel: null,
    },
  ]),
}));

const supabase = vi.hoisted(() => ({
  rpc: vi.fn(),
  signOut: vi.fn(async () => undefined),
  verifyOtp: vi.fn(),
}));

const redirect = vi.hoisted(() =>
  vi.fn((path: string) => {
    throw new Error(`redirect:${path}`);
  }),
);
const revalidatePath = vi.hoisted(() => vi.fn());

vi.mock("@/server/session", () => session);
vi.mock("@/server/queries", () => queries);
vi.mock("@/server/supabase", () => ({
  createClient: async () => ({
    rpc: supabase.rpc,
    auth: { signOut: supabase.signOut, verifyOtp: supabase.verifyOtp },
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("next/navigation", () => ({ redirect }));

beforeEach(() => {
  session.currentUserId.mockReset();
  session.currentUserId.mockResolvedValue("user-1");
  queries.searchRecipeCards.mockClear();
  queries.getOpenGroceryList.mockReset();
  queries.getOpenGroceryList.mockResolvedValue({ id: "list-1", status: "open" });
  queries.listGroceryItems.mockReset();
  queries.listGroceryItems.mockResolvedValue([
    {
      id: ITEM_ID,
      listId: "list-1",
      name: "Milk",
      upc: null,
      held: false,
      requestedBy: null,
      requestedLabel: null,
    },
  ]);
  supabase.rpc.mockReset();
  supabase.signOut.mockClear();
  supabase.verifyOtp.mockReset();
  redirect.mockClear();
  revalidatePath.mockClear();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("meal actions", () => {
  test("searches only for a signed-in cook and trims the filters", async () => {
    expect(await searchRecipes({ query: "  soup ", course: "  ", cuisine: null, mainIngredient: " tofu ", hideMushrooms: true })).toEqual([
      { id: RECIPE_ID, title: "Soup" },
    ]);
    expect(queries.searchRecipeCards).toHaveBeenCalledWith({
      query: "soup",
      course: null,
      cuisine: null,
      mainIngredient: "tofu",
      hideMushrooms: true,
    });
    session.currentUserId.mockResolvedValue(null);
    await expect(
      searchRecipes({ query: "soup", course: null, cuisine: null, mainIngredient: null, hideMushrooms: true }),
    ).rejects.toThrow("Sign in to search recipes.");
  });

  test("places, moves, edits, and removes a meal through the write RPCs", async () => {
    supabase.rpc.mockResolvedValue({ data: { ok: true, id: MEAL_ID, noop: false }, error: null });
    expect(await placeRecipe({ planDate: "2026-12-18", mealType: "dinner", recipeId: RECIPE_ID, notes: "hot" })).toMatchObject({
      ok: true,
      change: { kind: "insert", recipeId: RECIPE_ID },
    });
    expect(await placeNote({ planDate: "2026-12-18", mealType: "lunch", title: "Salad", notes: "" })).toMatchObject({
      ok: true,
      change: { kind: "insert", recipeId: null },
    });
    expect(await moveEntry({ id: MEAL_ID, planDate: "2026-12-19", mealType: "lunch" })).toMatchObject({
      ok: true,
      change: { kind: "move", id: MEAL_ID },
    });
    expect(await editEntry({ id: MEAL_ID, title: " Chili ", notes: " hot " })).toEqual({
      ok: true,
      change: { kind: "edit", id: MEAL_ID, title: "Chili", notes: "hot" },
    });
    expect(await removeEntry({ id: MEAL_ID })).toEqual({ ok: true, change: { kind: "remove", id: MEAL_ID } });
    const form = new FormData();
    form.set("recipeId", RECIPE_ID);
    form.set("planDate", "2026-12-18");
    form.set("mealType", "dinner");
    form.set("notes", "later");
    expect(await addRecipeToPlan(null, form)).toMatchObject({ ok: true });
    expect(revalidatePath).toHaveBeenCalledWith("/plan");
  });

  test("returns missing for a signed-out cook or a bad meal input, and a noop when the RPC says so", async () => {
    session.currentUserId.mockResolvedValue(null);
    expect(await placeRecipe({ planDate: "2026-12-18", mealType: "dinner", recipeId: RECIPE_ID })).toEqual({
      ok: false,
      reason: "missing",
    });
    expect(await placeNote({ planDate: "2026-12-18", mealType: "lunch", title: "Salad", notes: "" })).toEqual({
      ok: false,
      reason: "missing",
    });
    expect(await moveEntry({ id: MEAL_ID, planDate: "2026-12-19", mealType: "lunch" })).toEqual({
      ok: false,
      reason: "missing",
    });
    expect(await editEntry({ id: MEAL_ID, title: "Chili", notes: "" })).toEqual({ ok: false, reason: "missing" });
    expect(await removeEntry({ id: MEAL_ID })).toEqual({ ok: false, reason: "missing" });
    session.currentUserId.mockResolvedValue("user-1");
    expect(await placeRecipe({ planDate: "nope", mealType: "dinner", recipeId: RECIPE_ID })).toEqual({
      ok: false,
      reason: "missing",
    });
    expect(await placeNote({ planDate: "2026-12-18", mealType: "brunch", title: "Salad", notes: "" })).toEqual({
      ok: false,
      reason: "missing",
    });
    expect(await moveEntry({ id: "bad", planDate: "2026-12-19", mealType: "lunch" })).toEqual({
      ok: false,
      reason: "missing",
    });
    expect(await editEntry({ id: "bad", title: "Chili", notes: "" })).toEqual({ ok: false, reason: "missing" });
    expect(await removeEntry({ id: "bad" })).toEqual({ ok: false, reason: "missing" });
    supabase.rpc.mockResolvedValueOnce({ data: { ok: true, id: MEAL_ID, noop: true }, error: null });
    expect(await moveEntry({ id: MEAL_ID, planDate: "2026-12-18", mealType: "dinner" })).toEqual({
      ok: true,
      change: { kind: "noop" },
    });
    supabase.rpc.mockResolvedValueOnce({ data: { ok: false, reason: "missing" }, error: null });
    expect(await removeEntry({ id: MEAL_ID })).toEqual({ ok: false, reason: "missing" });
    supabase.rpc.mockResolvedValueOnce({ data: null, error: { message: "denied" } });
    await expect(removeEntry({ id: MEAL_ID })).rejects.toThrow(KITCHEN_WRITE_ERROR);
    supabase.rpc.mockResolvedValueOnce({ data: { nope: true }, error: null });
    await expect(removeEntry({ id: MEAL_ID })).rejects.toThrow(KITCHEN_WRITE_ERROR);
  });
});

describe("grocery, restaurant, and login actions", () => {
  test("adds, holds, renames, deletes, and orders grocery items", async () => {
    supabase.rpc.mockResolvedValue({ data: { ok: true, id: ITEM_ID }, error: null });
    expect(await addGroceryItem(" Milk ", "0123-4567-8905")).toEqual({ ok: true, id: ITEM_ID });
    expect(await holdGroceryItem(ITEM_ID)).toEqual({ ok: true, id: ITEM_ID });
    expect(await unholdGroceryItem(ITEM_ID)).toEqual({ ok: true, id: ITEM_ID });
    expect(await renameGroceryItem(ITEM_ID, "Oat milk")).toEqual({ ok: true, id: ITEM_ID });
    expect(await deleteGroceryItem(ITEM_ID)).toEqual({ ok: true, id: ITEM_ID });
    supabase.rpc.mockResolvedValueOnce({ data: { ok: true, nextListId: null }, error: null });
    expect(await orderGroceryList()).toEqual({ ok: true, nextListId: null });
    expect(revalidatePath).toHaveBeenCalledWith("/grocery");
    expect(session.currentUserId).toHaveBeenCalledTimes(6);
  });

  test("rejects a signed-out grocery write, a blank name, and a bad barcode", async () => {
    session.currentUserId.mockResolvedValue(null);
    expect(await addGroceryItem("Milk")).toEqual({ ok: false, reason: "missing" });
    session.currentUserId.mockResolvedValue("user-1");
    expect(await addGroceryItem("  ")).toEqual({ ok: false, reason: "blank" });
    expect(await addGroceryItem("Milk", "abc")).toEqual({ ok: false, reason: "upc" });
    session.currentUserId.mockResolvedValue(null);
    expect(await renameGroceryItem(ITEM_ID, "Milk")).toEqual({ ok: false, reason: "missing" });
    expect(await deleteGroceryItem(ITEM_ID)).toEqual({ ok: false, reason: "missing" });
    expect(await holdGroceryItem(ITEM_ID)).toEqual({ ok: false, reason: "missing" });
    expect(await orderGroceryList()).toEqual({ ok: false, reason: "missing" });
    session.currentUserId.mockResolvedValue("user-1");
    expect(await renameGroceryItem("bad", "Milk")).toEqual({ ok: false, reason: "missing" });
    expect(await deleteGroceryItem("bad")).toEqual({ ok: false, reason: "missing" });
    expect(await holdGroceryItem("bad")).toEqual({ ok: false, reason: "missing" });
    expect(await renameGroceryItem(ITEM_ID, " ")).toEqual({ ok: false, reason: "blank" });
    queries.getOpenGroceryList.mockResolvedValue(null);
    expect(await orderGroceryList()).toEqual({ ok: false, reason: "no-list" });
    queries.getOpenGroceryList.mockResolvedValue({ id: "list-1", status: "open" });
    queries.listGroceryItems.mockResolvedValue([]);
    expect(await orderGroceryList()).toEqual({ ok: false, reason: "empty" });
    queries.listGroceryItems.mockResolvedValue([
      {
        id: ITEM_ID,
        listId: "list-1",
        name: "Milk",
        upc: null,
        held: false,
        requestedBy: null,
        requestedLabel: null,
      },
    ]);
    supabase.rpc.mockResolvedValueOnce({ data: null, error: { message: "denied" } });
    await expect(orderGroceryList()).rejects.toThrow(KITCHEN_WRITE_ERROR);
    supabase.rpc.mockResolvedValueOnce({ data: { nope: true }, error: null });
    await expect(addGroceryItem("Milk")).rejects.toThrow(KITCHEN_WRITE_ERROR);
    session.currentUserId.mockResolvedValue(null);
    expect(await addGroceryItem("Milk")).toEqual({ ok: false, reason: "missing" });
  });

  test("saves, marks, and deletes a restaurant", async () => {
    supabase.rpc.mockResolvedValue({ data: { ok: true, id: PLACE_ID }, error: null });
    const input = {
      id: PLACE_ID,
      name: "Noodle House",
      notes: "",
      cuisine: "Thai",
      menuUrl: "",
      orders: [{ id: null, memberName: "Dad", orderText: "Pad thai" }],
    };
    expect(await saveRestaurant(input)).toEqual({ ok: true, id: PLACE_ID });
    expect(await markRestaurantOrdered(PLACE_ID)).toEqual({ ok: true, id: PLACE_ID });
    expect(await deleteRestaurant(PLACE_ID)).toEqual({ ok: true, id: PLACE_ID });
    expect(revalidatePath).toHaveBeenCalledWith("/restaurants");
    session.currentUserId.mockResolvedValue(null);
    expect(await saveRestaurant(input)).toEqual({ ok: false, reason: "missing" });
    expect(await markRestaurantOrdered(PLACE_ID)).toEqual({ ok: false, reason: "missing" });
    expect(await deleteRestaurant(PLACE_ID)).toEqual({ ok: false, reason: "missing" });
    session.currentUserId.mockResolvedValue("user-1");
    expect(await saveRestaurant({ ...input, name: "  " })).toMatchObject({ ok: false });
    expect(await markRestaurantOrdered("bad")).toEqual({ ok: false, reason: "missing" });
    expect(await deleteRestaurant("bad")).toEqual({ ok: false, reason: "missing" });
    supabase.rpc.mockResolvedValueOnce({ data: null, error: { message: "denied" } });
    await expect(deleteRestaurant(PLACE_ID)).rejects.toThrow(KITCHEN_WRITE_ERROR);
    supabase.rpc.mockResolvedValueOnce({ data: { nope: true }, error: null });
    await expect(markRestaurantOrdered(PLACE_ID)).rejects.toThrow(KITCHEN_WRITE_ERROR);
    supabase.rpc.mockResolvedValueOnce({ data: { nope: true }, error: null });
    await expect(saveRestaurant(input)).rejects.toThrow(KITCHEN_WRITE_ERROR);
  });

  test("saves a week start for a signed-in cook and rejects a bad value", async () => {
    supabase.rpc.mockResolvedValueOnce({ data: { ok: true, week_starts_on: "sunday" }, error: null });
    expect(await setWeekStartsOn("sunday")).toEqual({ ok: true, weekStartsOn: "sunday" });
    expect(supabase.rpc).toHaveBeenCalledWith("set_week_starts_on", { p_week_starts_on: "sunday" });
    expect(revalidatePath).toHaveBeenCalledWith("/settings");
    expect(revalidatePath).toHaveBeenCalledWith("/plan");
    expect(await setWeekStartsOn("friday")).toEqual({ ok: false, reason: "invalid" });
    session.currentUserId.mockResolvedValue(null);
    expect(await setWeekStartsOn("monday")).toEqual({ ok: false, reason: "missing" });
    session.currentUserId.mockResolvedValue("user-1");
    supabase.rpc.mockResolvedValueOnce({ data: { ok: false, reason: "invalid" }, error: null });
    expect(await setWeekStartsOn("monday")).toEqual({ ok: false, reason: "invalid" });
    supabase.rpc.mockResolvedValueOnce({ data: null, error: { message: "db" } });
    await expect(setWeekStartsOn("monday")).rejects.toThrow(KITCHEN_WRITE_ERROR);
    supabase.rpc.mockResolvedValueOnce({ data: { nope: true }, error: null });
    await expect(setWeekStartsOn("monday")).rejects.toThrow(KITCHEN_WRITE_ERROR);
  });

  test("verifies an invite-only login code and signs out", async () => {
    expect(await verifyLoginCode("  ", "123456")).toEqual({
      ok: false,
      message: "That code is not right. Check the email and try again.",
    });
    supabase.verifyOtp.mockResolvedValueOnce({ error: { message: "bad" } });
    expect(await verifyLoginCode("Cook@Example.com", "123456")).toEqual({
      ok: false,
      message: "That code is not right. Check the email and try again.",
    });
    supabase.verifyOtp.mockResolvedValueOnce({ error: null });
    supabase.rpc.mockResolvedValueOnce({ data: false, error: null });
    expect(await verifyLoginCode("Cook@Example.com", "123456")).toEqual({
      ok: false,
      message: "This kitchen is invite-only.",
    });
    expect(supabase.signOut).toHaveBeenCalled();
    supabase.verifyOtp.mockResolvedValueOnce({ error: null });
    supabase.rpc.mockResolvedValueOnce({ data: true, error: null });
    expect(await verifyLoginCode("Cook@Example.com", "123456")).toEqual({ ok: true });
    await expect(signOut()).rejects.toThrow("redirect:/login");
    expect(supabase.signOut).toHaveBeenCalled();
  });
});
