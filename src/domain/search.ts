import type { RecipeCard } from "@/domain/recipes";

export const SEARCH_LEG_LIMIT = 24;
export const SEARCH_PAGE_LIMIT = 48;

export type SearchFilters = {
  query: string;
  course: string | null;
  hideMushrooms: boolean;
};

export type SearchPlan =
  | { kind: "browse"; course: string | null; hideMushrooms: boolean }
  | {
      kind: "search";
      raw: string;
      websearch: string;
      prefix: string | null;
      titlePattern: string;
      course: string | null;
      hideMushrooms: boolean;
    };

type ParamValue = string | string[] | undefined;

export type SearchParamInput = {
  q?: ParamValue;
  c?: ParamValue;
  m?: ParamValue;
};

function first(value: ParamValue): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

export function filtersFromSearchParams(params: SearchParamInput): SearchFilters {
  const query = (first(params.q) ?? "").trim();
  const courseValue = (first(params.c) ?? "").trim();
  const mushroom = first(params.m);
  return {
    query,
    course: courseValue === "" ? null : courseValue,
    hideMushrooms: mushroom !== "show",
  };
}

function escapeLike(value: string): string {
  return value.replaceAll("\\", "\\\\").replaceAll("%", "\\%").replaceAll("_", "\\_");
}

function prefixQuery(raw: string): string | null {
  const tokens = raw.toLowerCase().match(/[a-z0-9]+/g);
  if (!tokens || tokens.length === 0) return null;
  return tokens.map((token) => `${token}:*`).join(" & ");
}

export function planSearch(filters: SearchFilters): SearchPlan {
  const raw = filters.query.trim();
  if (raw === "") {
    return { kind: "browse", course: filters.course, hideMushrooms: filters.hideMushrooms };
  }
  return {
    kind: "search",
    raw,
    websearch: raw,
    prefix: prefixQuery(raw),
    titlePattern: `%${escapeLike(raw)}%`,
    course: filters.course,
    hideMushrooms: filters.hideMushrooms,
  };
}

export function searchHref(
  pathname: string,
  filters: SearchFilters,
  extra?: readonly { name: string; value: string }[],
): string {
  const params = new URLSearchParams();
  for (const field of extra ?? []) {
    if (field.value !== "") params.set(field.name, field.value);
  }
  const query = filters.query.trim();
  if (query !== "") params.set("q", query);
  if (filters.course !== null && filters.course !== "") params.set("c", filters.course);
  if (!filters.hideMushrooms) params.set("m", "show");
  const search = params.toString();
  return search === "" ? pathname : `${pathname}?${search}`;
}

export function mergeSearchHits(legs: readonly (readonly RecipeCard[])[]): RecipeCard[] {
  const seen = new Set<string>();
  const merged: RecipeCard[] = [];
  for (const leg of legs) {
    for (const card of leg) {
      if (seen.has(card.id)) continue;
      seen.add(card.id);
      merged.push(card);
      if (merged.length === SEARCH_PAGE_LIMIT) return merged;
    }
  }
  return merged;
}
