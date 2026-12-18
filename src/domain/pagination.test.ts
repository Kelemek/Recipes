import { describe, expect, test } from "vitest";
import {
  canonicalListHref,
  filterListHref,
  listHref,
  pageOffset,
  pageTierSpans,
  pageWindow,
  parsePageIndex,
  parsePageSize,
  recipeListQuery,
} from "@/domain/pagination";
import type { SearchFilters } from "@/domain/search";

const blank: SearchFilters = {
  query: "",
  course: null,
  cuisine: null,
  mainIngredient: null,
  hideMushrooms: true,
};
const chicken: SearchFilters = {
  query: "chicken",
  course: "Soup",
  cuisine: null,
  mainIngredient: null,
  hideMushrooms: false,
};

describe("recipe list query", () => {
  test("defaults to page 1 and 24 when the URL omits them", () => {
    expect(recipeListQuery({})).toEqual({ page: 1, size: 24, sizeInUrl: false });
    expect(parsePageSize(null)).toBeNull();
    expect(parsePageSize("7")).toBeNull();
    expect(parsePageSize("48")).toBe(48);
    expect(parsePageIndex(undefined)).toBe(1);
    expect(parsePageIndex("0")).toBe(1);
    expect(parsePageIndex("2")).toBe(2);
    expect(parsePageIndex(" 3 ")).toBe(3);
    expect(parsePageIndex("100001")).toBe(100_000);
  });

  test("reads the first page and size values", () => {
    expect(recipeListQuery({ page: ["3", "4"], size: ["12", "48"] })).toEqual({
      page: 3,
      size: 12,
      sizeInUrl: true,
    });
    expect(recipeListQuery({ page: "nope", size: "24" })).toEqual({
      page: 1,
      size: 24,
      sizeInUrl: true,
    });
  });
});

describe("page window", () => {
  test("describes an empty list and a partial last page", () => {
    expect(pageWindow(4, 24, 0)).toEqual({
      page: 1,
      size: 24,
      total: 0,
      from: 0,
      to: 0,
      pages: 0,
      hasPrevious: false,
      hasNext: false,
    });
    expect(pageWindow(1, 24, 50)).toMatchObject({
      page: 1,
      from: 1,
      to: 24,
      pages: 3,
      hasPrevious: false,
      hasNext: true,
    });
    expect(pageWindow(3, 24, 50)).toMatchObject({
      page: 3,
      from: 49,
      to: 50,
      pages: 3,
      hasPrevious: true,
      hasNext: false,
    });
    expect(pageWindow(8, 24, 50).page).toBe(3);
    expect(pageOffset(1, 24)).toBe(0);
    expect(pageOffset(3, 12)).toBe(24);
  });
});

describe("page tiers", () => {
  test("walks a page across disjoint result tiers", () => {
    expect(pageTierSpans([10, 10, 10], 0, 5)).toEqual([{ tier: 0, offset: 0, limit: 5 }]);
    expect(pageTierSpans([10, 10, 10], 8, 5)).toEqual([
      { tier: 0, offset: 8, limit: 2 },
      { tier: 1, offset: 0, limit: 3 },
    ]);
    expect(pageTierSpans([10, 10, 10], 20, 5)).toEqual([{ tier: 2, offset: 0, limit: 5 }]);
    expect(pageTierSpans([10, 10, 10], 28, 5)).toEqual([{ tier: 2, offset: 8, limit: 2 }]);
    expect(pageTierSpans([0, 4, 0], 0, 10)).toEqual([{ tier: 1, offset: 0, limit: 4 }]);
    expect(pageTierSpans([5], 10, 5)).toEqual([]);
  });
});

describe("recipe list href", () => {
  test("omits page 1 and the default size, and resets page when filters change", () => {
    expect(listHref("/", blank, 1, 24)).toBe("/");
    expect(listHref("/", blank, 2, 24)).toBe("/?page=2");
    expect(listHref("/", chicken, 2, 12)).toBe("/?page=2&size=12&q=chicken&c=Soup&m=show");
    expect(listHref("/", chicken, 1, 24, undefined, { forceSize: true })).toBe(
      "/?size=24&q=chicken&c=Soup&m=show",
    );
    expect(
      filterListHref("/", blank, "?page=3&q=old", 48),
    ).toBe("/?size=48");
    expect(filterListHref("/", chicken, "?page=3&size=24&q=old", 48)).toBe(
      "/?size=24&q=chicken&c=Soup&m=show",
    );
    expect(
      filterListHref(
        "/",
        { ...chicken, cuisine: "Thai", mainIngredient: "Noodles" },
        "?page=4&size=12&q=old",
        null,
      ),
    ).toBe("/?size=12&q=chicken&c=Soup&u=Thai&i=Noodles&m=show");
    expect(
      filterListHref(
        "/plan",
        { query: "chicken", course: null, cuisine: null, mainIngredient: null, hideMushrooms: true },
        "?anchor=2026-12-14&view=week&page=2&q=soup",
        null,
        [
          { name: "anchor", value: "2026-12-14" },
          { name: "view", value: "week" },
        ],
      ),
    ).toBe("/plan?anchor=2026-12-14&view=week&q=chicken");
  });

  test("applies a stored size only when the URL omits one, and clamps the page", () => {
    expect(
      canonicalListHref({
        pathname: "/",
        filters: blank,
        search: "",
        storedSize: null,
        serverPage: 1,
        serverSize: 24,
      }),
    ).toBeNull();
    expect(
      canonicalListHref({
        pathname: "/",
        filters: blank,
        search: "",
        storedSize: 48,
        serverPage: 1,
        serverSize: 24,
      }),
    ).toBe("/?size=48");
    expect(
      canonicalListHref({
        pathname: "/",
        filters: blank,
        search: "?page=3",
        storedSize: 48,
        serverPage: 3,
        serverSize: 24,
      }),
    ).toBe("/?size=48");
    expect(
      canonicalListHref({
        pathname: "/",
        filters: blank,
        search: "?size=12",
        storedSize: 48,
        serverPage: 1,
        serverSize: 12,
      }),
    ).toBeNull();
    expect(
      canonicalListHref({
        pathname: "/",
        filters: blank,
        search: "?size=24",
        storedSize: 48,
        serverPage: 1,
        serverSize: 24,
      }),
    ).toBeNull();
    expect(
      canonicalListHref({
        pathname: "/",
        filters: chicken,
        search: "?q=chicken&c=Soup&m=show&page=9",
        storedSize: null,
        serverPage: 2,
        serverSize: 24,
      }),
    ).toBe("/?page=2&q=chicken&c=Soup&m=show");
    expect(
      canonicalListHref({
        pathname: "/",
        filters: chicken,
        search: "?q=chicken&c=Soup&m=show&size=48",
        storedSize: null,
        serverPage: 1,
        serverSize: 48,
      }),
    ).toBeNull();
    expect(
      canonicalListHref({
        pathname: "/",
        filters: blank,
        search: "?size=7&page=2",
        storedSize: null,
        serverPage: 2,
        serverSize: 24,
      }),
    ).toBe("/?page=2&size=24");
  });
});
