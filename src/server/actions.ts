"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isIsoDate, isWeekStartsOn, parseWeekStartsAck, type WeekStartsAck } from "@/domain/calendar";
import {
  cleanGroceryName,
  cleanGroceryUpc,
  parseGroceryAck,
  parseGroceryOrder,
  planGroceryOrder,
  type GroceryAck,
  type GroceryOrderResult,
} from "@/domain/grocery";
import {
  parseRestaurantAck,
  prepareRestaurantWrite,
  type RestaurantAck,
  type RestaurantInput,
} from "@/domain/restaurants";
import { isMealType, parseMealWriteAck, type MealType, type PlanResult } from "@/domain/meals";
import { isUuid, type RecipeCard } from "@/domain/recipes";
import type { SearchFilters } from "@/domain/search";
import { isCompleteOtp, normalizeLoginEmail } from "@/domain/otp";
import { getOpenGroceryList, listGroceryItems, searchRecipeCards } from "@/server/queries";
import { currentUserId } from "@/server/session";
import { createClient } from "@/server/supabase";
import { kitchenWriteFailure, KITCHEN_WRITE_ERROR, logKitchenError } from "@/server/kitchen-error";

export async function searchRecipes(filters: SearchFilters): Promise<RecipeCard[]> {
  if ((await currentUserId()) === null) throw new Error("Sign in to search recipes.");
  return searchRecipeCards({
    query: cleanText(filters.query) ?? "",
    course: cleanText(filters.course),
    cuisine: cleanText(filters.cuisine),
    mainIngredient: cleanText(filters.mainIngredient),
    hideMushrooms: filters.hideMushrooms !== false,
  });
}

function cleanText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

export async function placeRecipe(input: {
  planDate: string;
  mealType: string;
  recipeId: string;
  notes?: string;
}): Promise<PlanResult> {
  if ((await currentUserId()) === null) return { ok: false, reason: "missing" };
  if (!isIsoDate(input.planDate) || !isMealType(input.mealType) || !isUuid(input.recipeId)) {
    return { ok: false, reason: "missing" };
  }
  return mealWrite(
    "place_meal_entry",
    {
      p_plan_date: input.planDate,
      p_meal_type: input.mealType,
      p_recipe_id: input.recipeId,
      p_title: "",
      p_notes: typeof input.notes === "string" ? input.notes : "",
    },
    input.recipeId,
    { kind: "insert", planDate: input.planDate, mealType: input.mealType, recipeId: input.recipeId },
  );
}

export async function placeNote(input: {
  planDate: string;
  mealType: string;
  title: string;
  notes: string;
}): Promise<PlanResult> {
  if ((await currentUserId()) === null) return { ok: false, reason: "missing" };
  if (!isIsoDate(input.planDate) || !isMealType(input.mealType)) return { ok: false, reason: "missing" };
  return mealWrite(
    "place_meal_entry",
    {
      p_plan_date: input.planDate,
      p_meal_type: input.mealType,
      p_recipe_id: null,
      p_title: input.title,
      p_notes: input.notes,
    },
    null,
    { kind: "insert", planDate: input.planDate, mealType: input.mealType, recipeId: null },
  );
}

export async function moveEntry(input: { id: string; planDate: string; mealType: string }): Promise<PlanResult> {
  if ((await currentUserId()) === null) return { ok: false, reason: "missing" };
  if (!isUuid(input.id) || !isIsoDate(input.planDate) || !isMealType(input.mealType)) {
    return { ok: false, reason: "missing" };
  }
  return mealWrite(
    "move_meal_entry",
    { p_id: input.id, p_plan_date: input.planDate, p_meal_type: input.mealType },
    null,
    { kind: "move", id: input.id, planDate: input.planDate, mealType: input.mealType },
  );
}

export async function editEntry(input: { id: string; title: string; notes: string }): Promise<PlanResult> {
  if ((await currentUserId()) === null) return { ok: false, reason: "missing" };
  if (!isUuid(input.id)) return { ok: false, reason: "missing" };
  return mealWrite(
    "edit_meal_entry",
    { p_id: input.id, p_title: input.title, p_notes: input.notes },
    null,
    { kind: "edit", id: input.id, title: input.title.trim(), notes: input.notes.trim() },
  );
}

export async function removeEntry(input: { id: string }): Promise<PlanResult> {
  if ((await currentUserId()) === null) return { ok: false, reason: "missing" };
  if (!isUuid(input.id)) return { ok: false, reason: "missing" };
  return mealWrite("remove_meal_entry", { p_id: input.id }, null, { kind: "remove", id: input.id });
}

export async function addRecipeToPlan(_previous: PlanResult | null, formData: FormData): Promise<PlanResult> {
  const recipeId = formString(formData, "recipeId");
  const planDate = formString(formData, "planDate");
  const mealType = formString(formData, "mealType");
  const notes = formString(formData, "notes");
  return placeRecipe({ recipeId, planDate, mealType, notes });
}

export async function setWeekStartsOn(value: string): Promise<WeekStartsAck> {
  if ((await currentUserId()) === null) return { ok: false, reason: "missing" };
  if (!isWeekStartsOn(value)) return { ok: false, reason: "invalid" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("set_week_starts_on", { p_week_starts_on: value });
  if (error) kitchenWriteFailure("week start", error);
  const parsed = parseWeekStartsAck(data);
  if (!parsed) {
    logKitchenError("week start", "unexpected preference response");
    throw new Error(KITCHEN_WRITE_ERROR);
  }
  if (parsed.ok) {
    revalidatePath("/settings");
    revalidatePath("/plan");
  }
  return parsed;
}

export async function signOut(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

export async function verifyLoginCode(
  email: string,
  token: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const normalized = normalizeLoginEmail(email);
  if (normalized === "" || !isCompleteOtp(token)) {
    return { ok: false, message: "That code is not right. Check the email and try again." };
  }
  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({
    email: normalized,
    token,
    type: "email",
  });
  if (error) return { ok: false, message: "That code is not right. Check the email and try again." };
  const { data: member, error: memberError } = await supabase.rpc("is_kitchen_member");
  if (memberError || member !== true) {
    await supabase.auth.signOut();
    return { ok: false, message: "This kitchen is invite-only." };
  }
  return { ok: true };
}

export async function addGroceryItem(name: string, upc?: string | null): Promise<GroceryAck> {
  const cleaned = cleanGroceryName(name);
  if (!cleaned.ok) return cleaned;
  let cleanedUpc: string | null = null;
  if (typeof upc === "string" && upc.trim() !== "") {
    cleanedUpc = cleanGroceryUpc(upc);
    if (cleanedUpc === null) return { ok: false, reason: "upc" };
  }
  return groceryCall("add_grocery_item", {
    p_name: cleaned.name,
    p_requested_label: null,
    p_upc: cleanedUpc,
  });
}

export async function holdGroceryItem(id: string): Promise<GroceryAck> {
  return setGroceryItemHeld(id, true);
}

export async function unholdGroceryItem(id: string): Promise<GroceryAck> {
  return setGroceryItemHeld(id, false);
}

export async function renameGroceryItem(id: string, name: string): Promise<GroceryAck> {
  if (!isUuid(id)) return { ok: false, reason: "missing" };
  const cleaned = cleanGroceryName(name);
  if (!cleaned.ok) return cleaned;
  return groceryCall("rename_grocery_item", { p_id: id, p_name: cleaned.name });
}

export async function deleteGroceryItem(id: string): Promise<GroceryAck> {
  if (!isUuid(id)) return { ok: false, reason: "missing" };
  return groceryCall("delete_grocery_item", { p_id: id });
}

export async function orderGroceryList(): Promise<GroceryOrderResult> {
  if ((await currentUserId()) === null) return { ok: false, reason: "missing" };
  const list = await getOpenGroceryList();
  const items = list ? await listGroceryItems(list.id) : [];
  const planned = planGroceryOrder(list, items);
  if (!planned.ok) return planned;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("order_grocery_list");
  if (error) kitchenWriteFailure("order grocery", error);
  const parsed = parseGroceryOrder(data);
  if (!parsed) {
    logKitchenError("order grocery", "unexpected grocery response");
    throw new Error(KITCHEN_WRITE_ERROR);
  }
  revalidatePath("/grocery");
  return parsed;
}

type GroceryFn = "add_grocery_item" | "set_grocery_item_held" | "rename_grocery_item" | "delete_grocery_item";

async function groceryCall(
  fn: GroceryFn,
  args: {
    p_name?: string;
    p_requested_label?: string | null;
    p_upc?: string | null;
    p_id?: string;
    p_held?: boolean;
  },
): Promise<GroceryAck> {
  if ((await currentUserId()) === null) return { ok: false, reason: "missing" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc(fn, args);
  if (error) kitchenWriteFailure(fn, error);
  const parsed = parseGroceryAck(data);
  if (!parsed) {
    logKitchenError(fn, "unexpected grocery response");
    throw new Error(KITCHEN_WRITE_ERROR);
  }
  revalidatePath("/grocery");
  return parsed;
}

export async function saveRestaurant(input: RestaurantInput): Promise<RestaurantAck> {
  if ((await currentUserId()) === null) return { ok: false, reason: "missing" };
  const prepared = prepareRestaurantWrite(input);
  if (!prepared.ok) return prepared;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_restaurant", {
    p_id: input.id,
    p_name: prepared.restaurant.name,
    p_notes: prepared.restaurant.notes,
    p_cuisine: prepared.restaurant.cuisine,
    p_menu_url: prepared.restaurant.menuUrl,
    p_orders: prepared.restaurant.orders.map((order) => ({
      id: order.id,
      memberName: order.memberName,
      orderText: order.orderText,
    })),
  });
  if (error) kitchenWriteFailure("save restaurant", error);
  const parsed = parseRestaurantAck(data);
  if (!parsed) {
    logKitchenError("save restaurant", "unexpected restaurant response");
    throw new Error(KITCHEN_WRITE_ERROR);
  }
  revalidatePath("/restaurants");
  if (parsed.ok) revalidatePath(`/restaurants/${parsed.id}`);
  return parsed;
}

export async function markRestaurantOrdered(id: string): Promise<RestaurantAck> {
  if ((await currentUserId()) === null) return { ok: false, reason: "missing" };
  if (!isUuid(id)) return { ok: false, reason: "missing" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("mark_restaurant_ordered", { p_id: id });
  if (error) kitchenWriteFailure("mark restaurant ordered", error);
  const parsed = parseRestaurantAck(data);
  if (!parsed) {
    logKitchenError("mark restaurant ordered", "unexpected restaurant response");
    throw new Error(KITCHEN_WRITE_ERROR);
  }
  revalidatePath("/restaurants");
  revalidatePath(`/restaurants/${id}`);
  return parsed;
}

export async function deleteRestaurant(id: string): Promise<RestaurantAck> {
  if ((await currentUserId()) === null) return { ok: false, reason: "missing" };
  if (!isUuid(id)) return { ok: false, reason: "missing" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("delete_restaurant", { p_id: id });
  if (error) kitchenWriteFailure("delete restaurant", error);
  const parsed = parseRestaurantAck(data);
  if (!parsed) {
    logKitchenError("delete restaurant", "unexpected restaurant response");
    throw new Error(KITCHEN_WRITE_ERROR);
  }
  revalidatePath("/restaurants");
  revalidatePath(`/restaurants/${id}`);
  return parsed;
}

async function setGroceryItemHeld(id: string, held: boolean): Promise<GroceryAck> {
  if (!isUuid(id)) return { ok: false, reason: "missing" };
  return groceryCall("set_grocery_item_held", { p_id: id, p_held: held });
}

function formString(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

type MealFn = "place_meal_entry" | "move_meal_entry" | "edit_meal_entry" | "remove_meal_entry";

async function mealWrite(
  fn: MealFn,
  args: Record<string, string | null>,
  recipeId: string | null,
  change:
    | { kind: "insert"; planDate: string; mealType: MealType; recipeId: string | null }
    | { kind: "move"; id: string; planDate: string; mealType: MealType }
    | { kind: "edit"; id: string; title: string; notes: string }
    | { kind: "remove"; id: string },
): Promise<PlanResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc(fn, args);
  if (error) kitchenWriteFailure(fn, error);
  const parsed = parseMealWriteAck(data);
  if (!parsed) {
    logKitchenError(fn, "unexpected meal response");
    throw new Error(KITCHEN_WRITE_ERROR);
  }
  if (!parsed.ok) return parsed;
  revalidatePath("/plan");
  if (recipeId) revalidatePath(`/recipes/${recipeId}`);
  if (parsed.noop) return { ok: true, change: { kind: "noop" } };
  switch (change.kind) {
    case "insert":
      return {
        ok: true,
        change: {
          kind: "insert",
          planDate: change.planDate,
          mealType: change.mealType,
          recipeId: change.recipeId,
          title: "",
          notes: "",
          sortOrder: 0,
        },
      };
    case "move":
      return {
        ok: true,
        change: {
          kind: "move",
          id: change.id,
          planDate: change.planDate,
          mealType: change.mealType,
          sortOrder: 0,
        },
      };
    case "edit":
      return { ok: true, change: { kind: "edit", id: change.id, title: change.title, notes: change.notes } };
    case "remove":
      return { ok: true, change: { kind: "remove", id: change.id } };
    default: {
      const unreachable: never = change;
      return unreachable;
    }
  }
}
