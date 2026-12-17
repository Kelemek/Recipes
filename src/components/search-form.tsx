"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { courseOptions } from "@/domain/courses";
import { filtersFromSearchParams, searchHref, type SearchFilters } from "@/domain/search";

const TYPE_DELAY_MS = 200;

export function SearchForm({
  filters,
  action,
  idPrefix,
  hidden,
}: {
  filters: SearchFilters;
  action: string;
  idPrefix: string;
  hidden?: readonly { name: string; value: string }[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [query, setQuery] = useState(filters.query);
  const [course, setCourse] = useState(filters.course ?? "");
  const [hideMushrooms, setHideMushrooms] = useState(filters.hideMushrooms);
  const applied = useRef(filters);
  const courses = courseOptions(course === "" ? null : course);

  useEffect(() => {
    function onPop() {
      const params = new URLSearchParams(window.location.search);
      const next = filtersFromSearchParams({
        q: params.get("q") ?? undefined,
        c: params.get("c") ?? undefined,
        m: params.get("m") ?? undefined,
      });
      applied.current = next;
      setQuery(next.query);
      setCourse(next.course ?? "");
      setHideMushrooms(next.hideMushrooms);
    }
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    const next = draftFilters(query, course, hideMushrooms);
    if (sameFilters(next, applied.current)) return;
    const delay = next.query === applied.current.query ? 0 : TYPE_DELAY_MS;
    const handle = window.setTimeout(() => {
      const href = searchHref(action, next, hidden);
      applied.current = next;
      if (samePlace(href)) return;
      startTransition(() => {
        router.replace(href, { scroll: false });
      });
    }, delay);
    return () => window.clearTimeout(handle);
  }, [action, course, hidden, hideMushrooms, query, router]);

  return (
    <form
      action={action}
      className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_14rem_auto] sm:items-end"
      onSubmit={(event) => {
        event.preventDefault();
        const next = draftFilters(query, course, hideMushrooms);
        const href = searchHref(action, next, hidden);
        applied.current = next;
        if (samePlace(href)) return;
        startTransition(() => {
          router.replace(href, { scroll: false });
        });
      }}
    >
      <div>
        <label htmlFor={`${idPrefix}-q`}>Search recipes</label>
        <input
          id={`${idPrefix}-q`}
          name="q"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
      <div>
        <label htmlFor={`${idPrefix}-c`}>Course</label>
        <select
          id={`${idPrefix}-c`}
          name="c"
          value={course}
          onChange={(event) => setCourse(event.target.value)}
        >
          <option value="">All courses</option>
          {courses.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      </div>
      <label className="flex items-center gap-2 pb-2" htmlFor={`${idPrefix}-m`}>
        <input
          id={`${idPrefix}-m`}
          name="m"
          type="checkbox"
          value="hide"
          checked={hideMushrooms}
          onChange={(event) => setHideMushrooms(event.target.checked)}
        />
        Hide mushrooms
      </label>
      <button type="submit" className="sr-only">
        Search
      </button>
      {pending ? (
        <p className="sm:col-span-full" role="status">
          Searching.
        </p>
      ) : null}
    </form>
  );
}

function draftFilters(query: string, course: string, hideMushrooms: boolean): SearchFilters {
  const trimmedCourse = course.trim();
  return {
    query: query.trim(),
    course: trimmedCourse === "" ? null : trimmedCourse,
    hideMushrooms,
  };
}

function sameFilters(left: SearchFilters, right: SearchFilters): boolean {
  return left.query === right.query && left.course === right.course && left.hideMushrooms === right.hideMushrooms;
}

function samePlace(href: string): boolean {
  const target = new URL(href, window.location.origin);
  const current = new URL(window.location.href);
  return target.pathname === current.pathname && target.searchParams.toString() === current.searchParams.toString();
}
