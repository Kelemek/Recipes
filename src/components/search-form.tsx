"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { courseOptions } from "@/domain/courses";
import { canonicalListHref, filterListHref, type PageSize } from "@/domain/pagination";
import {
  activeFilterCount,
  filtersFromSearchParams,
  searchHref,
  type SearchFilterChoices,
  type SearchFilters,
} from "@/domain/search";
import { readStoredPageSize } from "@/components/page-size-storage";
import { FilterToggle } from "@/components/filter-toggle";
import { VoiceSearchField } from "@/components/voice-search-field";

const TYPE_DELAY_MS = 200;

export function SearchForm({
  filters,
  action,
  idPrefix,
  hidden,
  choices,
  syncPageSize = false,
  listPosition = null,
}: {
  filters: SearchFilters;
  action: string;
  idPrefix: string;
  hidden?: readonly { name: string; value: string }[];
  choices: SearchFilterChoices;
  /** Home page: keep the saved page size in the URL and reset `page` when filters change. */
  syncPageSize?: boolean;
  listPosition?: { page: number; size: PageSize } | null;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [query, setQuery] = useState(filters.query);
  const [course, setCourse] = useState(filters.course ?? "");
  const [cuisine, setCuisine] = useState(filters.cuisine ?? "");
  const [mainIngredient, setMainIngredient] = useState(filters.mainIngredient ?? "");
  const [hideMushrooms, setHideMushrooms] = useState(filters.hideMushrooms);
  const [open, setOpen] = useState(() => activeFilterCount(filters) > 0);
  const applied = useRef(filters);
  const [seenFilters, setSeenFilters] = useState(filters);
  const courses = courseOptions(course === "" ? null : course);
  const cuisines = listedOptions(cuisine, choices.cuisines);
  const ingredients = listedOptions(mainIngredient, choices.mainIngredients);
  const draft = useMemo(
    () => draftFilters(query, course, cuisine, mainIngredient, hideMushrooms),
    [course, cuisine, hideMushrooms, mainIngredient, query],
  );
  const count = activeFilterCount(draft);

  if (!sameFilters(filters, seenFilters)) {
    const shouldAdopt =
      sameFilters(draft, seenFilters) ||
      sameFilters(filters, draft) ||
      (isBlankFilters(filters) && typeof window !== "undefined" && isBlankFilters(filtersFromLocation()));
    setSeenFilters(filters);
    if (shouldAdopt) {
      setQuery(filters.query);
      setCourse(filters.course ?? "");
      setCuisine(filters.cuisine ?? "");
      setMainIngredient(filters.mainIngredient ?? "");
      setHideMushrooms(filters.hideMushrooms);
      if (activeFilterCount(filters) > 0) setOpen(true);
    }
  }

  useEffect(() => {
    function adopt(next: SearchFilters) {
      applied.current = next;
      setQuery(next.query);
      setCourse(next.course ?? "");
      setCuisine(next.cuisine ?? "");
      setMainIngredient(next.mainIngredient ?? "");
      setHideMushrooms(next.hideMushrooms);
      if (activeFilterCount(next) > 0) setOpen(true);
    }
    function onPop() {
      adopt(filtersFromLocation());
    }
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    if (!syncPageSize) return;
    if (!sameFilters(draft, filters)) return;
    const href = canonicalListHref({
      pathname: action,
      filters,
      extra: hidden,
      search: window.location.search,
      storedSize: readStoredPageSize(),
      serverPage: listPosition?.page ?? null,
      serverSize: listPosition?.size ?? null,
    });
    if (href === null) return;
    startTransition(() => {
      router.replace(href, { scroll: false });
    });
  }, [action, draft, filters, hidden, listPosition, router, syncPageSize]);

  useEffect(() => {
    if (sameFilters(draft, applied.current)) return;
    const delay = draft.query === applied.current.query ? 0 : TYPE_DELAY_MS;
    const handle = window.setTimeout(() => {
      const href = hrefForFilters(syncPageSize, action, draft, hidden);
      applied.current = draft;
      if (samePlace(href)) return;
      startTransition(() => {
        router.replace(href, { scroll: false });
      });
    }, delay);
    return () => window.clearTimeout(handle);
  }, [action, draft, hidden, router, syncPageSize]);

  return (
    <form
      action={action}
      className="grid gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        const href = hrefForFilters(syncPageSize, action, draft, hidden);
        applied.current = draft;
        if (samePlace(href)) return;
        startTransition(() => {
          router.replace(href, { scroll: false });
        });
      }}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="min-w-0 flex-1">
          <label htmlFor={`${idPrefix}-q`}>Search recipes</label>
          <VoiceSearchField
            id={`${idPrefix}-q`}
            name="q"
            type="search"
            value={query}
            commitInterim={false}
            onChange={setQuery}
          />
        </div>
        <FilterToggle
          open={open}
          count={count}
          controls={`${idPrefix}-filters`}
          onClick={() => setOpen((current) => !current)}
        />
      </div>
      <div id={`${idPrefix}-filters`} className={open ? "grid gap-3 sm:grid-cols-2" : "hidden"}>
        <FilterSelect
          id={`${idPrefix}-c`}
          name="c"
          label="Course"
          value={course}
          emptyLabel="All courses"
          options={courses}
          onChange={setCourse}
        />
        <FilterSelect
          id={`${idPrefix}-u`}
          name="u"
          label="Cuisine"
          value={cuisine}
          emptyLabel="All cuisines"
          options={cuisines}
          onChange={setCuisine}
        />
        <FilterSelect
          id={`${idPrefix}-i`}
          name="i"
          label="Main ingredient"
          value={mainIngredient}
          emptyLabel="All main ingredients"
          options={ingredients}
          onChange={setMainIngredient}
        />
        <div>
          <label htmlFor={`${idPrefix}-m`}>Mushrooms</label>
          <select
            id={`${idPrefix}-m`}
            name="m"
            value={hideMushrooms ? "" : "show"}
            onChange={(event) => {
              setHideMushrooms(event.target.value !== "show");
            }}
          >
            <option value="">Hide mushrooms</option>
            <option value="show">Include mushrooms</option>
          </select>
        </div>
      </div>
      <button type="submit" className="sr-only">
        Search
      </button>
      {isPending ? <p role="status">Updating recipes.</p> : null}
    </form>
  );
}

function FilterSelect({
  id,
  name,
  label,
  value,
  emptyLabel,
  options,
  onChange,
}: {
  id: string;
  name: string;
  label: string;
  value: string;
  emptyLabel: string;
  options: readonly string[];
  onChange: (value: string) => void;
}) {
  return (
    <div>
      <label htmlFor={id}>{label}</label>
      <select id={id} name={name} value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">{emptyLabel}</option>
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </div>
  );
}

function listedOptions(selected: string, options: readonly string[]): readonly string[] {
  if (selected === "" || options.includes(selected)) return options;
  return [selected, ...options];
}

function hrefForFilters(
  syncPageSize: boolean,
  action: string,
  next: SearchFilters,
  hidden: readonly { name: string; value: string }[] | undefined,
): string {
  if (!syncPageSize) return searchHref(action, next, hidden);
  return filterListHref(action, next, window.location.search, readStoredPageSize(), hidden);
}

function draftFilters(
  query: string,
  course: string,
  cuisine: string,
  mainIngredient: string,
  hideMushrooms: boolean,
): SearchFilters {
  return {
    query: query.trim(),
    course: blank(course),
    cuisine: blank(cuisine),
    mainIngredient: blank(mainIngredient),
    hideMushrooms,
  };
}

function blank(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

function isBlankFilters(filters: SearchFilters): boolean {
  return filters.query === "" && activeFilterCount(filters) === 0;
}

function sameFilters(left: SearchFilters, right: SearchFilters): boolean {
  return (
    left.query === right.query &&
    left.course === right.course &&
    left.cuisine === right.cuisine &&
    left.mainIngredient === right.mainIngredient &&
    left.hideMushrooms === right.hideMushrooms
  );
}

function filtersFromLocation(): SearchFilters {
  const params = new URLSearchParams(window.location.search);
  return filtersFromSearchParams({
    q: params.get("q") ?? undefined,
    c: params.get("c") ?? undefined,
    u: params.get("u") ?? undefined,
    i: params.get("i") ?? undefined,
    m: params.get("m") ?? undefined,
  });
}

function samePlace(href: string): boolean {
  const target = new URL(href, window.location.origin);
  const current = new URL(window.location.href);
  return target.pathname === current.pathname && target.searchParams.toString() === current.searchParams.toString();
}
