"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { listHref, PAGE_SIZES, parsePageSize, type PageWindow } from "@/domain/pagination";
import type { SearchFilters } from "@/domain/search";
import { writeStoredPageSize } from "@/components/page-size-storage";

const control =
  "rounded-md border border-ink/20 px-3 py-1.5 hover:bg-ink/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tomato";
const quiet = "rounded-md border border-ink/20 px-3 py-1.5 opacity-60";

export function RecipePagination({
  id,
  label,
  filters,
  list,
  sizeInUrl,
}: {
  id: string;
  label: string;
  filters: SearchFilters;
  list: PageWindow;
  sizeInUrl: boolean;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [chosen, setChosen] = useState(list.size);
  const [sizeFromServer, setSizeFromServer] = useState(list.size);
  if (list.size !== sizeFromServer) {
    setSizeFromServer(list.size);
    setChosen(list.size);
  }

  function chooseSize(value: string) {
    const next = parsePageSize(value);
    if (next === null || next === chosen) return;
    setChosen(next);
    writeStoredPageSize(next);
    const href = listHref("/", filters, 1, next, undefined, { forceSize: true });
    startTransition(() => {
      router.push(href);
    });
  }

  const linkOptions = { forceSize: sizeInUrl };
  return (
    <nav aria-label={label} className="flex flex-col items-center gap-3">
      <div className="flex w-full max-w-md flex-nowrap items-center justify-center gap-2 sm:gap-3">
        <PageLink href={listHref("/", filters, list.page - 1, list.size, undefined, linkOptions)} enabled={list.hasPrevious}>
          Previous
        </PageLink>
        <p className="shrink-0 whitespace-nowrap px-1 text-sm" aria-current="page">
          Page {list.page} of {list.pages}
        </p>
        <PageLink href={listHref("/", filters, list.page + 1, list.size, undefined, linkOptions)} enabled={list.hasNext}>
          Next
        </PageLink>
      </div>
      <div className="flex flex-nowrap items-center justify-center gap-2">
        <label htmlFor={id} className="mb-0 shrink-0 text-sm">
          Per page
        </label>
        <select
          id={id}
          className="w-24 shrink-0"
          value={String(chosen)}
          disabled={isPending}
          onChange={(event) => chooseSize(event.target.value)}
        >
          {PAGE_SIZES.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
        {isPending ? (
          <p role="status" className="text-sm">
            Loading recipes.
          </p>
        ) : null}
      </div>
    </nav>
  );
}

function PageLink({ href, enabled, children }: { href: string; enabled: boolean; children: string }) {
  if (!enabled) {
    return (
      <span className={quiet} aria-disabled="true">
        {children}
      </span>
    );
  }
  return (
    <Link href={href} className={control}>
      {children}
    </Link>
  );
}
