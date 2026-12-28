import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";

function sql(name: string): string {
  return readFileSync(path.join(process.cwd(), "supabase/migrations", name), "utf8");
}

describe("review migrations", () => {
  test("baselines recipes and meal_plan_entries without dropping rows", () => {
    const text = sql("20261219010000_recipes_meal_plan_baseline.sql");
    expect(text).toMatch(/create table if not exists public\.recipes/);
    expect(text).toMatch(/create table if not exists public\.meal_plan_entries/);
    expect(text.toLowerCase()).not.toMatch(/drop table/);
  });

  test("seeds kitchen members from auth users and stores no emails", () => {
    const text = sql("20261219020000_kitchen_members.sql");
    expect(text).toMatch(/create table if not exists public\.kitchen_members/);
    expect(text).toMatch(/insert into public\.kitchen_members \(user_id\)/);
    expect(text).toMatch(/select id from auth\.users/);
    expect(text).toMatch(/function public\.is_kitchen_member/);
    expect(text).not.toMatch(/@/);
  });

  test("makes recipes read-only and kitchen tables select-only for authenticated", () => {
    const text = sql("20261219030000_kitchen_grants_rls.sql");
    expect(text).toMatch(/grant select on table public\.recipes to authenticated/);
    expect(text).toMatch(/using \(public\.is_kitchen_member\(\)\)/);
    expect(text).toMatch(/revoke all on table public\.grocery_lists from authenticated/);
    expect(text).not.toMatch(/grant insert on table public\.recipes to authenticated/);
  });

  test("locks meal slots and reports a missing row", () => {
    const text = sql("20261219040000_meal_plan_writes.sql");
    expect(text).toMatch(/pg_advisory_xact_lock/);
    expect(text).toMatch(/function public\.place_meal_entry/);
    expect(text).toMatch(/reason', 'missing'/);
  });

  test("hardens grocery and restaurant RPCs", () => {
    const text = sql("20261219050000_grocery_restaurant_rpc_hardening.sql");
    expect(text).toMatch(/security definer/);
    expect(text).toMatch(/auth\.jwt\(\) ->> 'email'/);
    expect(text).toMatch(/reason', 'upc'/);
    expect(text).toMatch(/restaurants_name_lower_key/);
    expect(text).toMatch(/set search_path = public/);
    expect(text).toMatch(/too-long/);
    expect(text).not.toMatch(/@/);
  });

  test("loads distinct recipe filters in one call", () => {
    const text = sql("20261219060000_recipe_filter_options.sql");
    expect(text).toMatch(/function public\.list_recipe_filter_options/);
    expect(text).toMatch(/is_kitchen_member/);
  });

  test("evaluates kitchen membership once per select statement", () => {
    const text = sql("20261219070000_rls_initplan_kitchen_member.sql");
    expect(text).toMatch(/using \(\(select public\.is_kitchen_member\(\)\)\)/);
    expect(text).toMatch(/notify pgrst, 'reload schema'/);
    expect(text).not.toMatch(/using \(public\.is_kitchen_member\(\)\)/);
    expect(text).not.toMatch(/resume/i);
    expect(text).not.toMatch(/portfolio/i);
    expect(text).not.toMatch(/@/);
  });

  test("stores a per-user week start and writes it through an RPC", () => {
    const text = sql("20261228010000_kitchen_preferences.sql");
    expect(text).toMatch(/create table if not exists public\.kitchen_preferences/);
    expect(text).toMatch(/week_starts_on in \('monday', 'sunday'\)/);
    expect(text).toMatch(/user_id = \(select auth\.uid\(\)\)/);
    expect(text).toMatch(/function public\.set_week_starts_on/);
    expect(text).toMatch(/grant select on table public\.kitchen_preferences to authenticated/);
    expect(text).not.toMatch(/grant insert on table public\.kitchen_preferences to authenticated/);
    expect(text).not.toMatch(/@/);
  });
});
