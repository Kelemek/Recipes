import { afterEach, describe, expect, test } from "vitest";
import { isPublicPath, safeNextPath } from "@/domain/auth";
import {
  isIsoDate,
  isWeekStartsOn,
  localIsoDate,
  longDate,
  monthGrid,
  parseWeekStartsAck,
  parseWeekStartsOn,
  planView,
  rangeLabel,
  shiftAnchor,
  shiftIsoDate,
  shiftMonth,
  utcIsoDate,
  weekdayName,
  weekDates,
} from "@/domain/calendar";
import { courseOptions, COURSES } from "@/domain/courses";
import { requireSupabaseEnv } from "@/domain/env";
import { isMealType, parseMealEntry, parseMealWriteAck, planFailure } from "@/domain/meals";
import { otpSendError } from "@/domain/otp";
import { recipePhotoRewrite } from "@/domain/photos";
import { isUuid, parseRecipeCard, parseRecipeCards, parseRecipeDetail } from "@/domain/recipes";
import { parseRecipeFilterOptions } from "@/domain/search";
import { sessionCookieOptions } from "@/domain/session-cookie";

const RECIPE_ID = "7b0e6b4a-6d2e-4d1a-9c1a-2f5c8a1b0d11";

describe("calendar gaps", () => {
  test("rejects impossible dates and leaves a bad shift unchanged", () => {
    expect(isIsoDate("2026-02-30")).toBe(false);
    expect(isIsoDate("2026-13-01")).toBe(false);
    expect(isIsoDate("not-a-date")).toBe(false);
    expect(isIsoDate("2026-12-18")).toBe(true);
    expect(weekDates("nope")).toEqual([]);
    expect(monthGrid("nope")).toEqual([]);
    expect(shiftIsoDate("nope", 3)).toBe("nope");
    expect(shiftMonth("nope", 1)).toBe("nope");
    expect(weekdayName("nope")).toBe("");
    expect(longDate("nope")).toBe("nope");
    expect(rangeLabel("nope", "week")).toBe("nope");
    expect(rangeLabel("nope", "month")).toBe("nope");
  });

  test("steps months without overflowing the last day and labels the range", () => {
    expect(shiftMonth("2026-01-31", 1)).toBe("2026-02-28");
    expect(shiftMonth("2026-03-31", -1)).toBe("2026-02-28");
    expect(shiftAnchor("2026-12-18", "week", 1)).toBe("2026-12-25");
    expect(shiftAnchor("2026-12-18", "month", -1)).toBe("2026-11-18");
    expect(planView("month")).toBe("month");
    expect(planView("week")).toBe("week");
    expect(planView(undefined)).toBe("week");
    expect(weekdayName("2026-12-18")).toBe("Friday");
    expect(longDate("2026-12-18")).toBe("Friday, December 18");
    expect(rangeLabel("2026-12-18", "month")).toBe("December 2026");
    expect(rangeLabel("2026-12-18", "week")).toBe("December 14, 2026 to December 20, 2026");
    expect(rangeLabel("2026-12-18", "week", "sunday")).toBe("December 13, 2026 to December 19, 2026");
    expect(utcIsoDate(new Date("2026-12-18T23:00:00.000Z"))).toBe("2026-12-18");
    expect(localIsoDate(new Date(2026, 11, 18))).toBe("2026-12-18");
  });

  test("defaults an unset week start to Monday and reads a saved ack", () => {
    expect(parseWeekStartsOn(undefined)).toBe("monday");
    expect(parseWeekStartsOn("sunday")).toBe("sunday");
    expect(parseWeekStartsOn("friday")).toBe("monday");
    expect(isWeekStartsOn("monday")).toBe(true);
    expect(isWeekStartsOn("sunday")).toBe(true);
    expect(isWeekStartsOn("friday")).toBe(false);
    expect(parseWeekStartsAck({ ok: true, week_starts_on: "sunday" })).toEqual({
      ok: true,
      weekStartsOn: "sunday",
    });
    expect(parseWeekStartsAck({ ok: false, reason: "invalid" })).toEqual({ ok: false, reason: "invalid" });
    expect(parseWeekStartsAck({ ok: true, week_starts_on: "friday" })).toBeNull();
  });
});

describe("recipe parsers", () => {
  test("reads a card and a full recipe, and rejects a blank title", () => {
    expect(isUuid(RECIPE_ID)).toBe(true);
    expect(isUuid("not-a-uuid")).toBe(false);
    expect(parseRecipeCard(null)).toBeNull();
    expect(parseRecipeCards("nope")).toBeNull();
    expect(parseRecipeCard({ id: RECIPE_ID, title: "  " })).toBeNull();
    expect(
      parseRecipeCard({
        id: RECIPE_ID,
        title: " Soup ",
        course: " Soup ",
        photo_path: " /photos/soup.webp ",
        total_time: "45",
        has_mushrooms: true,
      }),
    ).toEqual({
      id: RECIPE_ID,
      title: "Soup",
      course: "Soup",
      photoPath: "/photos/soup.webp",
      totalMinutes: 45,
      hasMushrooms: true,
    });
    expect(parseRecipeDetail({ id: RECIPE_ID, title: "Soup" })).toMatchObject({
      cuisine: null,
      ingredients: [],
      tags: [],
      nutrition: null,
    });
    expect(
      parseRecipeDetail({
        id: RECIPE_ID,
        title: "Soup",
        cuisine: " Thai ",
        ingredients: "onion\n\nstock",
        directions: "simmer",
        tags: ["weeknight", "  ", 3],
        rating: "4",
        nutrition: { calories: " 120 ", fat: "", protein: 3 },
      }),
    ).toMatchObject({
      cuisine: "Thai",
      ingredients: ["onion", "stock"],
      directions: ["simmer"],
      tags: ["weeknight"],
      rating: 4,
      nutrition: { calories: "120", fat: null, protein: null },
    });
  });
});

describe("meal parsers and labels", () => {
  test("reads a stored meal and a JSON write ack", () => {
    expect(isMealType("lunch")).toBe(true);
    expect(isMealType("brunch")).toBe(false);
    expect(planFailure("empty-title")).toBe("Add a title before saving.");
    expect(planFailure("missing")).toBe("That recipe or meal is no longer available.");
    expect(parseMealEntry(null)).toBeNull();
    expect(
      parseMealEntry({
        id: "meal-1",
        plan_date: "2026-12-18",
        meal_type: "lunch",
        title: " Soup ",
        recipe_id: "",
        notes: 3,
        sort_order: "2",
      }),
    ).toEqual({
      id: "meal-1",
      planDate: "2026-12-18",
      mealType: "lunch",
      recipeId: null,
      title: "Soup",
      notes: "",
      sortOrder: 2,
    });
    expect(parseMealWriteAck('{"ok":true,"id":"meal-1"}')).toEqual({ ok: true, id: "meal-1", noop: false });
    expect(parseMealWriteAck("{")).toBeNull();
    expect(parseMealWriteAck({ ok: false, reason: "empty-title" })).toEqual({ ok: false, reason: "empty-title" });
    expect(parseMealWriteAck({ ok: false, reason: "nope" })).toBeNull();
  });
});

describe("env, photos, auth, search, theme cookies, courses, otp", () => {
  const original = { ...process.env };

  afterEach(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = original.NEXT_PUBLIC_SUPABASE_URL;
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = original.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = original.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  });

  test("reads the publishable key, then the anon key, and fails closed when either is missing", () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = " https://example.supabase.co ";
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = " publishable ";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";
    expect(requireSupabaseEnv()).toEqual({ url: "https://example.supabase.co", key: "publishable" });
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "  ";
    expect(requireSupabaseEnv()).toEqual({ url: "https://example.supabase.co", key: "anon" });
    process.env.NEXT_PUBLIC_SUPABASE_URL = "";
    expect(() => requireSupabaseEnv()).toThrow(/Missing NEXT_PUBLIC_SUPABASE_URL/);
  });

  test("rejects a blank photo rewrite and covers remaining public paths", () => {
    expect(() => recipePhotoRewrite("  ")).toThrow(/NEXT_PUBLIC_SUPABASE_URL is missing/);
    expect(isPublicPath("/icon.png")).toBe(true);
    expect(isPublicPath("/apple-icon.png")).toBe(true);
    expect(isPublicPath("/icons")).toBe(true);
    expect(isPublicPath("/photos")).toBe(true);
    expect(safeNextPath(null)).toBe("/");
    expect(safeNextPath("https://evil.example")).toBe("/");
    expect(safeNextPath("/login")).toBe("/");
    expect(safeNextPath("/plan?x=1")).toBe("/plan?x=1");
    expect(safeNextPath("/%")).toBe("/");
    expect(safeNextPath("/\\evil")).toBe("/");
  });

  test("parses filter options from JSON and rejects a broken payload", () => {
    expect(parseRecipeFilterOptions('{"cuisines":[" Thai "],"mainIngredients":["Tofu"]}')).toEqual({
      cuisines: ["Thai"],
      mainIngredients: ["Tofu"],
    });
    expect(parseRecipeFilterOptions("{")).toBeNull();
    expect(parseRecipeFilterOptions({ cuisines: [1], mainIngredients: [] })).toBeNull();
    expect(parseRecipeFilterOptions([])).toBeNull();
  });

  test("keeps a custom course, cookie flags, and a passthrough OTP error", () => {
    expect(courseOptions(null)).toEqual([...COURSES]);
    expect(courseOptions("Soup")[0]).toBe("Appetizers");
    expect(courseOptions("Family")).toEqual(["Family", ...COURSES]);
    expect(sessionCookieOptions(true)).toMatchObject({ httpOnly: true, secure: true, sameSite: "lax" });
    expect(otpSendError("User not found")).toBe("That email is not on the invite list.");
    expect(otpSendError("Mailbox full")).toBe("Mailbox full");
  });
});
