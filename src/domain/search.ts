import type { RecipeCard } from "@/domain/recipes";

export const SEARCH_LEG_LIMIT = 24;
export const SEARCH_PAGE_LIMIT = 48;

export type SearchFilters = {
  query: string;
  course: string | null;
  cuisine: string | null;
  mainIngredient: string | null;
  hideMushrooms: boolean;
};

export type SearchFilterChoices = {
  cuisines: readonly string[];
  mainIngredients: readonly string[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringList(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  const items: string[] = [];
  for (const item of value) {
    if (typeof item !== "string") return null;
    const trimmed = item.trim();
    if (trimmed !== "") items.push(trimmed);
  }
  return items;
}

export function parseRecipeFilterOptions(value: unknown): SearchFilterChoices | null {
  const record = typeof value === "string" ? parseJsonRecord(value) : isRecord(value) ? value : null;
  if (!record) return null;
  const cuisines = stringList(record.cuisines);
  const mainIngredients = stringList(record.mainIngredients);
  if (!cuisines || !mainIngredients) return null;
  return { cuisines, mainIngredients };
}

function parseJsonRecord(value: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(value);
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

type SearchScope = {
  course: string | null;
  cuisine: string | null;
  mainIngredient: string | null;
  hideMushrooms: boolean;
};

export type SearchPlan =
  | ({ kind: "browse" } & SearchScope)
  | ({
      kind: "search";
      raw: string;
      websearch: string;
      prefix: string | null;
      titlePattern: string;
      titleRegexes: readonly string[];
    } & SearchScope);

type ParamValue = string | string[] | undefined;

export type SearchParamInput = {
  q?: ParamValue;
  c?: ParamValue;
  /** Cuisine. */
  u?: ParamValue;
  /** Main ingredient. */
  i?: ParamValue;
  m?: ParamValue;
};

function first(value: ParamValue): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

function optionalText(value: ParamValue): string | null {
  const trimmed = (first(value) ?? "").trim();
  return trimmed === "" ? null : trimmed;
}

export function filtersFromSearchParams(params: SearchParamInput): SearchFilters {
  const mushroom = first(params.m);
  return {
    query: (first(params.q) ?? "").trim(),
    course: optionalText(params.c),
    cuisine: optionalText(params.u),
    mainIngredient: optionalText(params.i),
    hideMushrooms: mushroom !== "show",
  };
}

export function trayIsActive(filters: SearchFilters): boolean {
  return filters.query !== "" || activeFilterCount(filters) > 0;
}

/** Counts panel filters that differ from the defaults. The search box is separate. */
export function activeFilterCount(filters: SearchFilters): number {
  let count = 0;
  if (filters.course !== null && filters.course !== "") count += 1;
  if (filters.cuisine !== null && filters.cuisine !== "") count += 1;
  if (filters.mainIngredient !== null && filters.mainIngredient !== "") count += 1;
  if (!filters.hideMushrooms) count += 1;
  return count;
}

function escapeLike(value: string): string {
  return value.replaceAll("\\", "\\\\").replaceAll("%", "\\%").replaceAll("_", "\\_");
}

const APOSTROPHES = /['\u2018\u2019]/g;

function searchTokens(raw: string): string[] {
  const tokens = raw.replace(APOSTROPHES, "").toLowerCase().match(/[a-z0-9]+/g) ?? [];
  if (tokens.length > 1) return tokens.filter((token) => token !== "and");
  return tokens;
}

function tokenTitleRegex(token: string): string {
  return token.split("").join("['\u2018\u2019]?");
}

function prefixQuery(tokens: readonly string[]): string | null {
  if (tokens.length === 0) return null;
  return tokens.map((token) => `${token}:*`).join(" & ");
}

function websearchForms(token: string): string[] {
  if (token.length >= 4 && token.startsWith("s")) return [token, `s'${token.slice(1)}`];
  return [token];
}

function websearchQuery(tokens: readonly string[], raw: string): string {
  if (tokens.length === 0) return raw;
  let phrases: string[][] = [[]];
  for (const token of tokens) {
    const next: string[][] = [];
    for (const phrase of phrases) {
      for (const form of websearchForms(token)) {
        next.push([...phrase, form]);
      }
    }
    phrases = next;
  }
  return phrases.map((phrase) => phrase.join(" ")).join(" or ");
}

export function matchesSearchText(text: string, plan: Extract<SearchPlan, { kind: "search" }>): boolean {
  if (plan.titleRegexes.length === 0) {
    const needle = plan.raw.toLowerCase();
    return needle !== "" && text.toLowerCase().includes(needle);
  }
  return plan.titleRegexes.every((pattern) => new RegExp(pattern, "i").test(text));
}

function scopeFromFilters(filters: SearchFilters): SearchScope {
  return {
    course: filters.course,
    cuisine: filters.cuisine,
    mainIngredient: filters.mainIngredient,
    hideMushrooms: filters.hideMushrooms,
  };
}

export function planSearch(filters: SearchFilters): SearchPlan {
  const scope = scopeFromFilters(filters);
  const raw = filters.query.trim();
  if (raw === "") return { kind: "browse", ...scope };
  const tokens = searchTokens(raw);
  return {
    kind: "search",
    raw,
    websearch: websearchQuery(tokens, raw),
    prefix: prefixQuery(tokens),
    titlePattern: `%${escapeLike(raw)}%`,
    titleRegexes: tokens.map(tokenTitleRegex),
    ...scope,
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
  if (filters.cuisine !== null && filters.cuisine !== "") params.set("u", filters.cuisine);
  if (filters.mainIngredient !== null && filters.mainIngredient !== "") params.set("i", filters.mainIngredient);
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
