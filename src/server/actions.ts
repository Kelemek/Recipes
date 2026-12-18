"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isIsoDate } from "@/domain/calendar";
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
import {
  appendMeal,
  editMeal,
  isMealType,
  moveMeal,
  removeMeal,
  type MealChange,
  type PlanResult,
} from "@/domain/meals";
import { isUuid, type RecipeCard } from "@/domain/recipes";
import type { SearchFilters } from "@/domain/search";
import { getMeal, getOpenGroceryList, getRecipe, listGroceryItems, listSlot, searchRecipeCards } from "@/server/queries";
import { currentRequester, currentUserId } from "@/server/session";
import { createClient } from "@/server/supabase";

export async function searchRecipes(filters: SearchFilters): Promise<RecipeCard[]> {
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
  if (!isIsoDate(input.planDate) || !isMealType(input.mealType)) return { ok: false, reason: "missing" };
  const recipe = await getRecipe(input.recipeId);
  if (!recipe) return { ok: false, reason: "missing" };
  const slot = await listSlot(input.planDate, input.mealType);
  const result = appendMeal(slot, {
    kind: "recipe",
    planDate: input.planDate,
    mealType: input.mealType,
    recipeId: recipe.id,
    title: recipe.title,
    notes: typeof input.notes === "string" ? input.notes : "",
  });
  return commit(result, recipe.id);
}

export async function placeNote(input: {
  planDate: string;
  mealType: string;
  title: string;
  notes: string;
}): Promise<PlanResult> {
  if (!isIsoDate(input.planDate) || !isMealType(input.mealType)) return { ok: false, reason: "missing" };
  const slot = await listSlot(input.planDate, input.mealType);
  const result = appendMeal(slot, {
    kind: "note",
    planDate: input.planDate,
    mealType: input.mealType,
    title: input.title,
    notes: input.notes,
  });
  return commit(result, null);
}

export async function moveEntry(input: { id: string; planDate: string; mealType: string }): Promise<PlanResult> {
  if (!isIsoDate(input.planDate) || !isMealType(input.mealType)) return { ok: false, reason: "missing" };
  const current = await getMeal(input.id);
  const slot = await listSlot(input.planDate, input.mealType);
  const entries = current && !slot.some((entry) => entry.id === current.id) ? [...slot, current] : slot;
  const result = moveMeal(entries, input.id, input.planDate, input.mealType);
  return commit(result, current?.recipeId ?? null);
}

export async function editEntry(input: { id: string; title: string; notes: string }): Promise<PlanResult> {
  const current = await getMeal(input.id);
  const result = editMeal(current ? [current] : [], input.id, input.title, input.notes);
  return commit(result, current?.recipeId ?? null);
}

export async function removeEntry(input: { id: string }): Promise<PlanResult> {
  const current = await getMeal(input.id);
  const result = removeMeal(current ? [current] : [], input.id);
  return commit(result, current?.recipeId ?? null);
}

export async function addRecipeToPlan(_previous: PlanResult | null, formData: FormData): Promise<PlanResult> {
  const recipeId = formString(formData, "recipeId");
  const planDate = formString(formData, "planDate");
  const mealType = formString(formData, "mealType");
  const notes = formString(formData, "notes");
  return placeRecipe({ recipeId, planDate, mealType, notes });
}

export async function signOut(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

export async function addGroceryItem(name: string, upc?: string | null): Promise<GroceryAck> {
  const cleaned = cleanGroceryName(name);
  if (!cleaned.ok) return cleaned;
  const requester = await currentRequester();
  return groceryCall("add_grocery_item", {
    p_name: cleaned.name,
    p_requested_label: requester?.label ?? null,
    p_upc: typeof upc === "string" ? cleanGroceryUpc(upc) : null,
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
  const list = await getOpenGroceryList();
  const items = list ? await listGroceryItems(list.id) : [];
  const planned = planGroceryOrder(list, items);
  if (!planned.ok) return planned;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("order_grocery_list");
  if (error) throw new Error(error.message);
  const parsed = parseGroceryOrder(data);
  if (!parsed) throw new Error("Unexpected grocery response.");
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
  const supabase = await createClient();
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(error.message);
  const parsed = parseGroceryAck(data);
  if (!parsed) throw new Error("Unexpected grocery response.");
  revalidatePath("/grocery");
  return parsed;
}

export async function saveRestaurant(input: RestaurantInput): Promise<RestaurantAck> {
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
  if (error) throw new Error(error.message);
  const parsed = parseRestaurantAck(data);
  if (!parsed) throw new Error("Unexpected restaurant response.");
  revalidatePath("/restaurants");
  if (parsed.ok) revalidatePath(`/restaurants/${parsed.id}`);
  return parsed;
}

export async function markRestaurantOrdered(id: string): Promise<RestaurantAck> {
  if (!isUuid(id)) return { ok: false, reason: "missing" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("mark_restaurant_ordered", { p_id: id });
  if (error) throw new Error(error.message);
  const parsed = parseRestaurantAck(data);
  if (!parsed) throw new Error("Unexpected restaurant response.");
  revalidatePath("/restaurants");
  revalidatePath(`/restaurants/${id}`);
  return parsed;
}

export async function deleteRestaurant(id: string): Promise<RestaurantAck> {
  if (!isUuid(id)) return { ok: false, reason: "missing" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("delete_restaurant", { p_id: id });
  if (error) throw new Error(error.message);
  const parsed = parseRestaurantAck(data);
  if (!parsed) throw new Error("Unexpected restaurant response.");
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

async function commit(result: PlanResult, recipeId: string | null): Promise<PlanResult> {
  if (!result.ok || result.change.kind === "noop") return result;
  await persist(result.change);
  revalidatePath("/plan");
  if (recipeId) revalidatePath(`/recipes/${recipeId}`);
  return result;
}

async function persist(change: MealChange): Promise<void> {
  const supabase = await createClient();
  const userId = await currentUserId();
  switch (change.kind) {
    case "noop":
      return;
    case "insert": {
      const { error } = await supabase.from("meal_plan_entries").insert({
        plan_date: change.planDate,
        meal_type: change.mealType,
        recipe_id: change.recipeId,
        title: change.title,
        notes: change.notes === "" ? null : change.notes,
        sort_order: change.sortOrder,
        created_by: userId,
      });
      if (error) throw new Error(error.message);
      return;
    }
    case "move": {
      const { error } = await supabase
        .from("meal_plan_entries")
        .update({
          plan_date: change.planDate,
          meal_type: change.mealType,
          sort_order: change.sortOrder,
        })
        .eq("id", change.id);
      if (error) throw new Error(error.message);
      return;
    }
    case "edit": {
      const { error } = await supabase
        .from("meal_plan_entries")
        .update({
          title: change.title,
          notes: change.notes === "" ? null : change.notes,
        })
        .eq("id", change.id);
      if (error) throw new Error(error.message);
      return;
    }
    case "remove": {
      const { error } = await supabase.from("meal_plan_entries").delete().eq("id", change.id);
      if (error) throw new Error(error.message);
      return;
    }
    default: {
      const unreachable: never = change;
      throw new Error(unreachable);
    }
  }
}
