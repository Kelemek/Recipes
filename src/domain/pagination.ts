import { searchHref, type SearchFilters } from "@/domain/search";

export const PAGE_SIZES = [12, 24, 48] as const;
export type PageSize = (typeof PAGE_SIZES)[number];
export const DEFAULT_PAGE_SIZE: PageSize = 24;
export const PAGE_PARAM = "page";
export const PAGE_SIZE_PARAM = "size";
export const PAGE_SIZE_STORAGE_KEY = "recipes-page-size";

const MAX_PAGE_INDEX = 100_000;

type ParamValue = string | string[] | undefined;

export type RecipeListQuery = {
  page: number;
  size: PageSize;
  /** True when the URL included one of the page-size options. */
  sizeInUrl: boolean;
};

export type PageWindow = {
  page: number;
  size: PageSize;
  total: number;
  from: number;
  to: number;
  pages: number;
  hasPrevious: boolean;
  hasNext: boolean;
};

export type TierSpan = {
  tier: number;
  offset: number;
  limit: number;
};

export type ListHrefOptions = {
  /** Keep `size` in the URL even when it is the default. */
  forceSize?: boolean;
};

function first(value: ParamValue): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

export function parsePageSize(value: string | null | undefined): PageSize | null {
  if (value == null) return null;
  const parsed = Number(value);
  for (const size of PAGE_SIZES) {
    if (size === parsed) return size;
  }
  return null;
}

export function parsePageIndex(value: string | null | undefined): number {
  if (value == null) return 1;
  const trimmed = value.trim();
  if (!/^[1-9]\d*$/.test(trimmed)) return 1;
  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed)) return MAX_PAGE_INDEX;
  return Math.min(parsed, MAX_PAGE_INDEX);
}

export function recipeListQuery(params: { page?: ParamValue; size?: ParamValue }): RecipeListQuery {
  const explicit = parsePageSize(first(params.size));
  return {
    page: parsePageIndex(first(params.page)),
    size: explicit ?? DEFAULT_PAGE_SIZE,
    sizeInUrl: explicit !== null,
  };
}

export function pageOffset(page: number, size: number): number {
  const safePage = Number.isFinite(page) && page > 1 ? Math.floor(page) : 1;
  const safeSize = Number.isFinite(size) && size > 0 ? Math.floor(size) : 1;
  return (safePage - 1) * safeSize;
}

export function pageWindow(requestedPage: number, size: PageSize, total: number): PageWindow {
  const safeTotal = Number.isFinite(total) && total > 0 ? Math.floor(total) : 0;
  const pages = safeTotal === 0 ? 0 : Math.ceil(safeTotal / size);
  const requested = Number.isFinite(requestedPage) ? Math.floor(requestedPage) : 1;
  const page = pages === 0 ? 1 : Math.min(Math.max(requested, 1), pages);
  if (safeTotal === 0) {
    return {
      page: 1,
      size,
      total: 0,
      from: 0,
      to: 0,
      pages: 0,
      hasPrevious: false,
      hasNext: false,
    };
  }
  const start = pageOffset(page, size);
  const shown = Math.min(size, safeTotal - start);
  return {
    page,
    size,
    total: safeTotal,
    from: start + 1,
    to: start + shown,
    pages,
    hasPrevious: page > 1,
    hasNext: page < pages,
  };
}

/** Slices one page across ordered, disjoint result tiers. */
export function pageTierSpans(counts: readonly number[], offset: number, limit: number): TierSpan[] {
  if (limit <= 0) return [];
  const spans: TierSpan[] = [];
  let skip = offset > 0 ? Math.floor(offset) : 0;
  let need = Math.floor(limit);
  for (let tier = 0; tier < counts.length && need > 0; tier += 1) {
    const raw = counts[tier] ?? 0;
    const count = raw > 0 ? Math.floor(raw) : 0;
    if (count === 0) continue;
    if (skip >= count) {
      skip -= count;
      continue;
    }
    const take = Math.min(need, count - skip);
    spans.push({ tier, offset: skip, limit: take });
    need -= take;
    skip = 0;
  }
  return spans;
}

export function listHref(
  pathname: string,
  filters: SearchFilters,
  page: number,
  size: PageSize,
  extra?: readonly { name: string; value: string }[],
  options?: ListHrefOptions,
): string {
  const fields = [...(extra ?? [])];
  const safePage = page > 1 ? Math.min(Math.floor(page), MAX_PAGE_INDEX) : 1;
  if (safePage > 1) fields.push({ name: PAGE_PARAM, value: String(safePage) });
  if (options?.forceSize || size !== DEFAULT_PAGE_SIZE) {
    fields.push({ name: PAGE_SIZE_PARAM, value: String(size) });
  }
  return searchHref(pathname, filters, fields);
}

export function filterListHref(
  pathname: string,
  filters: SearchFilters,
  search: string,
  storedSize: PageSize | null,
  extra?: readonly { name: string; value: string }[],
): string {
  const current = new URLSearchParams(search);
  const explicit = parsePageSize(current.get(PAGE_SIZE_PARAM));
  const size = explicit ?? storedSize ?? DEFAULT_PAGE_SIZE;
  return listHref(pathname, filters, 1, size, extra, { forceSize: explicit !== null });
}

export function canonicalListHref(input: {
  pathname: string;
  filters: SearchFilters;
  extra?: readonly { name: string; value: string }[];
  search: string;
  storedSize: PageSize | null;
  serverPage: number | null;
  serverSize: PageSize | null;
}): string | null {
  const current = new URLSearchParams(input.search);
  const explicit = parsePageSize(current.get(PAGE_SIZE_PARAM));
  const serverSize = input.serverSize ?? DEFAULT_PAGE_SIZE;
  const serverPage = input.serverPage ?? parsePageIndex(current.get(PAGE_PARAM));
  const invalidSize = explicit === null && current.has(PAGE_SIZE_PARAM);
  const resolved = explicit ?? input.storedSize ?? DEFAULT_PAGE_SIZE;
  const forceSize = explicit !== null || invalidSize;
  const targetPage = explicit === null && resolved !== serverSize ? 1 : serverPage;
  const href = listHref(input.pathname, input.filters, targetPage, resolved, input.extra, { forceSize });
  if (hrefMatches(input.pathname, input.search, href)) return null;
  return href;
}

function hrefMatches(pathname: string, search: string, href: string): boolean {
  const next = new URL(href, "http://local");
  if (next.pathname !== pathname) return false;
  return paramsKey(new URLSearchParams(search)) === paramsKey(next.searchParams);
}

function paramsKey(params: URLSearchParams): string {
  const entries = [...params.entries()].sort((left, right) => {
    const name = left[0].localeCompare(right[0]);
    if (name !== 0) return name;
    return left[1].localeCompare(right[1]);
  });
  return new URLSearchParams(entries).toString();
}
