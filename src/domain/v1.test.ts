import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { isPublicPath, safeNextPath } from "@/domain/auth";
import { isCompleteOtp, normalizeLoginEmail, otpDigits, otpSendError } from "@/domain/otp";
import {
  authCookiesToRenew,
  cookieIsSecure,
  isAuthSessionCookie,
  SESSION_COOKIE_MAX_AGE_SECONDS,
} from "@/domain/session-cookie";
import { monthGrid, utcIsoDateMinusOne, weekDates } from "@/domain/calendar";
import {
  appendMeal,
  applyPlacements,
  dragSourceStyle,
  editMeal,
  moveMeal,
  pendingPlacements,
  placementForMove,
  removeMeal,
  type MealEntry,
} from "@/domain/meals";
import { recipePhotoObjectPath, recipePhotoRewrite } from "@/domain/photos";
import type { RecipeCard } from "@/domain/recipes";
import { mealPlanHref } from "@/domain/plan-url";
import { kitchenSection } from "@/domain/sections";
import { activeFilterCount, filtersFromSearchParams, matchesSearchText, mergeSearchHits, parseRecipeFilterOptions, planSearch, searchHref, trayIsActive } from "@/domain/search";
import { parseMealEntries, parseMealWriteAck } from "@/domain/meals";
import { parseRecipeCards } from "@/domain/recipes";

function entry(partial: Pick<MealEntry, "id" | "planDate" | "mealType" | "sortOrder"> & Partial<MealEntry>): MealEntry {
  return {
    id: partial.id,
    planDate: partial.planDate,
    mealType: partial.mealType,
    sortOrder: partial.sortOrder,
    recipeId: partial.recipeId ?? null,
    title: partial.title ?? partial.id,
    notes: partial.notes ?? "",
  };
}

function card(id: string): RecipeCard {
  return {
    id,
    title: id,
    course: null,
    photoPath: null,
    totalMinutes: null,
    hasMushrooms: false,
  };
}

describe("filtersFromSearchParams", () => {
  test("hides mushrooms unless m=show, trims q, and keeps c", () => {
    expect(filtersFromSearchParams({})).toEqual({
      query: "",
      course: null,
      cuisine: null,
      mainIngredient: null,
      hideMushrooms: true,
    });
    expect(filtersFromSearchParams({ q: "  chicken ", c: "Soup", m: "show" })).toEqual({
      query: "chicken",
      course: "Soup",
      cuisine: null,
      mainIngredient: null,
      hideMushrooms: false,
    });
    expect(filtersFromSearchParams({ c: "Weeknight", m: "hide" })).toEqual({
      query: "",
      course: "Weeknight",
      cuisine: null,
      mainIngredient: null,
      hideMushrooms: true,
    });
    expect(filtersFromSearchParams({ m: ["hide", "show"] }).hideMushrooms).toBe(true);
    expect(filtersFromSearchParams({ m: ["show"] }).hideMushrooms).toBe(false);
  });

  test("reads cuisine from u and main ingredient from i", () => {
    expect(filtersFromSearchParams({ u: "  Thai ", i: ["  Tofu ", "Beef"], c: "Soup" })).toEqual({
      query: "",
      course: "Soup",
      cuisine: "Thai",
      mainIngredient: "Tofu",
      hideMushrooms: true,
    });
    expect(filtersFromSearchParams({ u: "   ", i: ["", "Beef"] })).toMatchObject({
      cuisine: null,
      mainIngredient: null,
    });
    expect(filtersFromSearchParams({ u: ["Italian", "Thai"], i: ["Beef", "Tofu"] })).toMatchObject({
      cuisine: "Italian",
      mainIngredient: "Beef",
    });
    expect(
      searchHref("/", {
        query: "",
        course: null,
        cuisine: "Thai",
        mainIngredient: "Tofu",
        hideMushrooms: true,
      }),
    ).toBe("/?u=Thai&i=Tofu");
    expect(
      activeFilterCount({
        query: "noodles",
        course: null,
        cuisine: "Thai",
        mainIngredient: null,
        hideMushrooms: false,
      }),
    ).toBe(2);
    expect(
      activeFilterCount({
        query: "noodles",
        course: null,
        cuisine: null,
        mainIngredient: null,
        hideMushrooms: true,
      }),
    ).toBe(0);
  });
});

describe("searchHref", () => {
  test("keeps a blank browse on the path and writes the active filters", () => {
    expect(
      searchHref("/", {
        query: "  ",
        course: null,
        cuisine: null,
        mainIngredient: null,
        hideMushrooms: true,
      }),
    ).toBe("/");
    expect(
      searchHref("/", {
        query: "chicken",
        course: "Soup",
        cuisine: "Italian",
        mainIngredient: "Chicken",
        hideMushrooms: false,
      }),
    ).toBe("/?q=chicken&c=Soup&u=Italian&i=Chicken&m=show");
    expect(
      searchHref("/plan", { query: "chicken", course: null, cuisine: null, mainIngredient: null, hideMushrooms: true }, [
        { name: "anchor", value: "2026-12-14" },
        { name: "view", value: "week" },
      ]),
    ).toBe("/plan?anchor=2026-12-14&view=week&q=chicken");
  });
});

describe("planSearch", () => {
  test("browses a blank query and searches with prefix tokens and an escaped percent", () => {
    expect(
      planSearch({ query: "   ", course: "Soup", cuisine: "Thai", mainIngredient: null, hideMushrooms: true }),
    ).toEqual({
      kind: "browse",
      course: "Soup",
      cuisine: "Thai",
      mainIngredient: null,
      hideMushrooms: true,
    });
    const plan = planSearch({
      query: "Chicken 100%",
      course: null,
      cuisine: null,
      mainIngredient: "Chicken",
      hideMushrooms: false,
    });
    expect(plan).toEqual({
      kind: "search",
      raw: "Chicken 100%",
      websearch: "chicken 100",
      prefix: "chicken:* & 100:*",
      titlePattern: "%Chicken 100\\%%",
      titleRegexes: ["c['\u2018\u2019]?h['\u2018\u2019]?i['\u2018\u2019]?c['\u2018\u2019]?k['\u2018\u2019]?e['\u2018\u2019]?n", "1['\u2018\u2019]?0['\u2018\u2019]?0"],
      course: null,
      cuisine: null,
      mainIngredient: "Chicken",
      hideMushrooms: false,
    });
  });

  test("matches apostrophes, and versus ampersand, and scrambled title words", () => {
    const culvers = planSearch({
      query: "culvers",
      course: null,
      cuisine: null,
      mainIngredient: null,
      hideMushrooms: true,
    });
    const culverPossessive = planSearch({
      query: "Culver's",
      course: null,
      cuisine: null,
      mainIngredient: null,
      hideMushrooms: true,
    });
    expect(culvers.kind).toBe("search");
    expect(culverPossessive.kind).toBe("search");
    if (culvers.kind !== "search" || culverPossessive.kind !== "search") return;
    expect(matchesSearchText("Culver's ButterBurger", culvers)).toBe(true);
    expect(matchesSearchText("Culver\u2019s ButterBurger", culvers)).toBe(true);
    expect(matchesSearchText("Culver's ButterBurger", culverPossessive)).toBe(true);
    expect(matchesSearchText("Cheese soup", culvers)).toBe(false);

    const andQuery = planSearch({
      query: "macaroni and cheese",
      course: null,
      cuisine: null,
      mainIngredient: null,
      hideMushrooms: true,
    });
    const ampQuery = planSearch({
      query: "macaroni & cheese",
      course: null,
      cuisine: null,
      mainIngredient: null,
      hideMushrooms: true,
    });
    expect(andQuery.kind).toBe("search");
    expect(ampQuery.kind).toBe("search");
    if (andQuery.kind !== "search" || ampQuery.kind !== "search") return;
    expect(andQuery.prefix).toBe(ampQuery.prefix);
    expect(andQuery.titleRegexes).toEqual(ampQuery.titleRegexes);
    expect(andQuery.websearch).toBe(ampQuery.websearch);
    expect(matchesSearchText("Macaroni & Cheese", andQuery)).toBe(true);
    expect(matchesSearchText("Macaroni and Cheese", ampQuery)).toBe(true);

    const scrambled = planSearch({
      query: "cheese mac",
      course: null,
      cuisine: null,
      mainIngredient: null,
      hideMushrooms: true,
    });
    const ordered = planSearch({
      query: "mac cheese",
      course: null,
      cuisine: null,
      mainIngredient: null,
      hideMushrooms: true,
    });
    expect(scrambled.kind).toBe("search");
    expect(ordered.kind).toBe("search");
    if (scrambled.kind !== "search" || ordered.kind !== "search") return;
    expect(scrambled.prefix).toBe("cheese:* & mac:*");
    expect(ordered.prefix).toBe("mac:* & cheese:*");
    expect(scrambled.websearch).toBe("cheese mac");
    expect(matchesSearchText("Mac and Cheese", scrambled)).toBe(true);
    expect(matchesSearchText("Homemade Mac & Cheese", scrambled)).toBe(true);
    expect(matchesSearchText("Cheese soup", scrambled)).toBe(false);

    const smores = planSearch({
      query: "smores",
      course: null,
      cuisine: null,
      mainIngredient: null,
      hideMushrooms: true,
    });
    expect(smores.kind).toBe("search");
    if (smores.kind !== "search") return;
    expect(smores.websearch).toBe("smores or s'mores");
    expect(matchesSearchText("Baked S'mores Doughnuts", smores)).toBe(true);
    expect(matchesSearchText("Baked S\u2019mores Doughnuts", smores)).toBe(true);

    const smoresSoup = planSearch({
      query: "smores soup",
      course: null,
      cuisine: null,
      mainIngredient: null,
      hideMushrooms: true,
    });
    expect(smoresSoup.kind).toBe("search");
    if (smoresSoup.kind !== "search") return;
    expect(smoresSoup.websearch).toBe("smores soup or s'mores soup or smores s'oup");

    const onlyAnd = planSearch({
      query: "and",
      course: null,
      cuisine: null,
      mainIngredient: null,
      hideMushrooms: true,
    });
    expect(onlyAnd.kind).toBe("search");
    if (onlyAnd.kind !== "search") return;
    expect(onlyAnd.prefix).toBe("and:*");
    expect(matchesSearchText("Mac and Cheese", onlyAnd)).toBe(true);

    const punctuation = planSearch({
      query: "%%%",
      course: null,
      cuisine: null,
      mainIngredient: null,
      hideMushrooms: true,
    });
    expect(punctuation.kind).toBe("search");
    if (punctuation.kind !== "search") return;
    expect(punctuation.prefix).toBeNull();
    expect(punctuation.titleRegexes).toEqual([]);
    expect(punctuation.titlePattern).toBe("%\\%\\%\\%%");
    expect(matchesSearchText("Mac and Cheese", punctuation)).toBe(false);
    expect(matchesSearchText("Sale 100%%% off", punctuation)).toBe(true);
  });
});

describe("mergeSearchHits", () => {
  test("keeps earlier legs, drops duplicate ids, and caps at 48", () => {
    const merged = mergeSearchHits([[card("a"), card("b")], [card("b"), card("c")], [card("d")]]);
    expect(merged.map((item) => item.id)).toEqual(["a", "b", "c", "d"]);
    const first = Array.from({ length: 30 }, (_, index) => card(`a-${index}`));
    const second = Array.from({ length: 30 }, (_, index) => card(`b-${index}`));
    const capped = mergeSearchHits([first, second]);
    expect(capped).toHaveLength(48);
    expect(capped[0]?.id).toBe("a-0");
    expect(capped[29]?.id).toBe("a-29");
    expect(capped[30]?.id).toBe("b-0");
    expect(capped[47]?.id).toBe("b-17");
  });
});

describe("tray and parsers", () => {
  test("opens the plan tray for a query or a filter", () => {
    expect(
      trayIsActive({ query: "", course: null, cuisine: null, mainIngredient: null, hideMushrooms: true }),
    ).toBe(false);
    expect(
      trayIsActive({ query: "", course: "Soup", cuisine: null, mainIngredient: null, hideMushrooms: true }),
    ).toBe(true);
    expect(
      trayIsActive({ query: "chicken", course: null, cuisine: null, mainIngredient: null, hideMushrooms: true }),
    ).toBe(true);
  });

  test("fails closed on a bad recipe or meal row", () => {
    expect(parseRecipeCards([{ id: "bad" }])).toBeNull();
    expect(parseMealEntries([{ id: "bad" }])).toBeNull();
    expect(parseMealWriteAck({ ok: true, id: "meal-1", noop: true })).toEqual({
      ok: true,
      id: "meal-1",
      noop: true,
    });
    expect(parseRecipeFilterOptions({ cuisines: ["Thai"], mainIngredients: ["Tofu"] })).toEqual({
      cuisines: ["Thai"],
      mainIngredients: ["Tofu"],
    });
  });
});

describe("meals", () => {
  const lunch = entry({ id: "lunch", planDate: "2026-12-14", mealType: "lunch", sortOrder: 0, title: "Soup" });
  const dinner = entry({
    id: "dinner",
    planDate: "2026-12-14",
    mealType: "dinner",
    sortOrder: 4,
    title: "Steak",
    recipeId: "recipe-1",
  });

  test("appends with separate lunch and dinner counters", () => {
    expect(
      appendMeal([lunch, dinner], {
        kind: "note",
        planDate: "2026-12-14",
        mealType: "lunch",
        title: " Salad ",
        notes: "  ",
      }),
    ).toEqual({
      ok: true,
      change: {
        kind: "insert",
        planDate: "2026-12-14",
        mealType: "lunch",
        recipeId: null,
        title: "Salad",
        notes: "",
        sortOrder: 1,
      },
    });
    expect(
      appendMeal([lunch, dinner], {
        kind: "recipe",
        planDate: "2026-12-14",
        mealType: "dinner",
        recipeId: "recipe-2",
        title: "Fish",
        notes: "lemon",
      }),
    ).toMatchObject({ ok: true, change: { kind: "insert", mealType: "dinner", sortOrder: 5, recipeId: "recipe-2" } });
    expect(
      appendMeal([lunch], {
        kind: "note",
        planDate: "2026-12-14",
        mealType: "dinner",
        title: "Tacos",
        notes: "",
      }),
    ).toMatchObject({ ok: true, change: { sortOrder: 0, mealType: "dinner" } });
  });

  test("rejects a blank title, treats the same slot as noop, and reports a missing id", () => {
    expect(
      appendMeal([], { kind: "note", planDate: "2026-12-15", mealType: "lunch", title: "  ", notes: "" }),
    ).toEqual({ ok: false, reason: "empty-title" });
    expect(moveMeal([lunch], lunch.id, lunch.planDate, "lunch")).toEqual({ ok: true, change: { kind: "noop" } });
    expect(moveMeal([lunch], "missing", "2026-12-15", "dinner")).toEqual({ ok: false, reason: "missing" });
    expect(moveMeal([lunch, dinner], lunch.id, dinner.planDate, "dinner")).toEqual({
      ok: true,
      change: {
        kind: "move",
        id: lunch.id,
        planDate: dinner.planDate,
        mealType: "dinner",
        sortOrder: 5,
      },
    });
  });

  test("edits and removes an entry", () => {
    expect(editMeal([lunch], lunch.id, "  Chili ", "hot")).toEqual({
      ok: true,
      change: { kind: "edit", id: lunch.id, title: "Chili", notes: "hot" },
    });
    expect(editMeal([lunch], lunch.id, " ", "")).toEqual({ ok: false, reason: "empty-title" });
    expect(editMeal([], lunch.id, "Chili", "")).toEqual({ ok: false, reason: "missing" });
    expect(removeMeal([lunch], lunch.id)).toEqual({ ok: true, change: { kind: "remove", id: lunch.id } });
    expect(removeMeal([lunch], "missing")).toEqual({ ok: false, reason: "missing" });
  });

  test("hides the source meal while the drag overlay is showing", () => {
    expect(dragSourceStyle(true)).toEqual({ opacity: 0 });
    expect(dragSourceStyle(false)).toBeUndefined();
  });

  test("keeps a dropped meal on the new slot while the server list is still stale", () => {
    const placement = placementForMove([lunch, dinner], lunch.id, "2026-12-16", "dinner");
    expect(placement).toEqual({ id: lunch.id, planDate: "2026-12-16", mealType: "dinner", sortOrder: 0 });
    expect(placementForMove([lunch, dinner], lunch.id, dinner.planDate, "dinner")).toEqual({
      id: lunch.id,
      planDate: dinner.planDate,
      mealType: "dinner",
      sortOrder: 5,
    });
    expect(placementForMove([lunch], lunch.id, lunch.planDate, "lunch")).toBeNull();
    expect(placementForMove([lunch], "missing", "2026-12-16", "dinner")).toBeNull();
    if (!placement) return;
    const stale = [lunch, dinner];
    const optimistic = applyPlacements(stale, [placement]);
    expect(optimistic.find((item) => item.id === lunch.id)).toMatchObject({
      planDate: "2026-12-16",
      mealType: "dinner",
      sortOrder: 0,
    });
    expect(optimistic.find((item) => item.id === dinner.id)).toEqual(dinner);
    expect(stale[0]).toEqual(lunch);
    expect(pendingPlacements(stale, [placement])).toEqual([placement]);
    expect(pendingPlacements(optimistic, [placement])).toEqual([]);
    expect(pendingPlacements(stale.filter((item) => item.id !== lunch.id), [placement])).toEqual([]);
    expect(applyPlacements(stale, [])).toEqual(stale);
  });
});

describe("calendar", () => {
  test("builds the December 2026 week and month around a Thursday", () => {
    expect(weekDates("2026-12-17")).toEqual([
      "2026-12-14",
      "2026-12-15",
      "2026-12-16",
      "2026-12-17",
      "2026-12-18",
      "2026-12-19",
      "2026-12-20",
    ]);
    const grid = monthGrid("2026-12-17");
    expect(grid[0]?.[0]).toBe("2026-11-30");
    expect(grid[0]).toHaveLength(7);
    expect(grid.at(-1)?.at(-1)).toBe("2027-01-03");
    expect(grid.flat()).toContain("2026-12-01");
    expect(grid.flat()).toContain("2026-12-31");
  });

  test("starts the week on Sunday when that preference is set", () => {
    expect(weekDates("2026-12-17", "sunday")).toEqual([
      "2026-12-13",
      "2026-12-14",
      "2026-12-15",
      "2026-12-16",
      "2026-12-17",
      "2026-12-18",
      "2026-12-19",
    ]);
    const grid = monthGrid("2026-12-17", "sunday");
    expect(grid[0]?.[0]).toBe("2026-11-29");
    expect(grid.at(-1)?.at(-1)).toBe("2027-01-02");
  });

  test("steps one UTC day back so a local today filter can keep tonight", () => {
    expect(utcIsoDateMinusOne(new Date("2026-12-19T02:00:00.000Z"))).toBe("2026-12-18");
  });
});

describe("otp", () => {
  test("keeps six digits and rejects a short code", () => {
    expect(normalizeLoginEmail("  Cook@Example.com ")).toBe("cook@example.com");
    expect(otpDigits("12a3-4567")).toBe("123456");
    expect(isCompleteOtp("123456")).toBe(true);
    expect(isCompleteOtp("12345")).toBe(false);
    expect(isCompleteOtp("")).toBe(false);
    expect(otpSendError("Signups not allowed for otp")).toBe("That email is not on the invite list.");
    expect(otpSendError("Email rate limit exceeded")).toMatch(/Too many codes/);
  });
});

describe("session cookies", () => {
  test("renews the auth cookie for 400 days and leaves other cookies alone", () => {
    expect(SESSION_COOKIE_MAX_AGE_SECONDS).toBe(400 * 24 * 60 * 60);
    expect(cookieIsSecure("https:")).toBe(true);
    expect(cookieIsSecure("https,http")).toBe(true);
    expect(cookieIsSecure("http")).toBe(false);
    expect(isAuthSessionCookie("sb-jlfafedgfvkkbwcxfkdh-auth-token")).toBe(true);
    expect(isAuthSessionCookie("sb-jlfafedgfvkkbwcxfkdh-auth-token.0")).toBe(true);
    expect(isAuthSessionCookie("sb-jlfafedgfvkkbwcxfkdh-auth-token-code-verifier")).toBe(false);
    expect(
      authCookiesToRenew(
        [
          { name: "sb-ref-auth-token", value: "fresh" },
          { name: "sb-ref-auth-token.1", value: "chunk" },
          { name: "sb-ref-auth-token.2", value: "" },
          { name: "sb-ref-auth-token-code-verifier", value: "ignore" },
          { name: "theme", value: "paper" },
        ],
        ["sb-ref-auth-token"],
      ),
    ).toEqual([{ name: "sb-ref-auth-token.1", value: "chunk" }]);
  });
});

describe("kitchen sections", () => {
  test("treats the meal plan and grocery list as their own sections", () => {
    expect(kitchenSection("/")).toBe("recipes");
    expect(kitchenSection("/recipes/7b0e6b4a-6d2e-4d1a-9c1a-2f5c8a1b0d11")).toBe("recipes");
    expect(kitchenSection("/plan")).toBe("plan");
    expect(kitchenSection("/plan/week")).toBe("plan");
    expect(kitchenSection("/planning")).toBe("recipes");
    expect(kitchenSection("/grocery")).toBe("grocery");
    expect(kitchenSection("/grocery/past")).toBe("grocery");
    expect(kitchenSection("/groceries")).toBe("recipes");
    expect(kitchenSection("/restaurants")).toBe("restaurants");
    expect(kitchenSection("/restaurants/7b0e6b4a-6d2e-4d1a-9c1a-2f5c8a1b0d11")).toBe("restaurants");
    expect(kitchenSection("/restaurant")).toBe("recipes");
    expect(kitchenSection("/settings")).toBe("settings");
    expect(kitchenSection("/settings/theme")).toBe("settings");
    expect(kitchenSection("/setting")).toBe("recipes");
  });

  test("opens this week when today is known", () => {
    expect(mealPlanHref(null)).toBe("/plan");
    expect(mealPlanHref("")).toBe("/plan");
    expect(mealPlanHref("2026-12-16")).toBe("/plan?anchor=2026-12-16&view=week");
  });
});

describe("auth paths", () => {
  test("treats login, photos, and site icons as public", () => {
    expect(isPublicPath("/photos/foo.webp")).toBe(true);
    expect(isPublicPath("/login")).toBe(true);
    expect(isPublicPath("/auth/callback")).toBe(false);
    expect(isPublicPath("/favicon.ico")).toBe(true);
    expect(isPublicPath("/icon")).toBe(true);
    expect(isPublicPath("/apple-icon")).toBe(true);
    expect(isPublicPath("/manifest.webmanifest")).toBe(true);
    expect(isPublicPath("/icons/icon-192.png")).toBe(true);
    expect(isPublicPath("/plan")).toBe(false);
  });

  test("rejects a protocol-relative next path", () => {
    expect(safeNextPath("//evil.example")).toBe("/");
    expect(safeNextPath("/plan")).toBe("/plan");
  });
});

describe("recipePhotoRewrite", () => {
  test("points at the public recipe-photos bucket", () => {
    expect(recipePhotoRewrite("https://example.supabase.co")).toMatch(
      /\/storage\/v1\/object\/public\/recipe-photos\/:path\*$/,
    );
    expect(recipePhotoRewrite("https://example.supabase.co/")).toBe(
      "https://example.supabase.co/storage/v1/object/public/recipe-photos/:path*",
    );
  });

  test("rejects photo path traversal", () => {
    expect(recipePhotoObjectPath(["soup.webp"])).toBe("soup.webp");
    expect(recipePhotoObjectPath(["..", "secret"])).toBeNull();
  });
});

describe("proxy matcher", () => {
  test("source excludes photos and unauthenticated icon assets", () => {
    const source = readFileSync(path.join(process.cwd(), "src/proxy.ts"), "utf8");
    const matcher = source.slice(source.indexOf("matcher:"));
    expect(matcher).toContain("photos");
    expect(matcher).toContain("favicon.ico");
    expect(matcher).toContain("apple-icon");
    expect(matcher).toContain("webmanifest");
    expect(matcher).toContain("icons/");
  });
});
