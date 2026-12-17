"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { localIsoDate, type PlanView } from "@/domain/calendar";
import { planHref } from "@/domain/plan-url";
import type { SearchFilters } from "@/domain/search";

export function TodayButton({ view, filters }: { view: PlanView; filters: SearchFilters }) {
  const router = useRouter();
  return (
    <button
      type="button"
      className="rounded-md border border-ink/20 px-3 py-1.5 hover:bg-ink/5"
      onClick={() => {
        router.push(planHref({ anchor: localIsoDate(new Date()), view, filters }));
      }}
    >
      Today
    </button>
  );
}

export function PlanBootstrap() {
  const router = useRouter();
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    params.set("anchor", localIsoDate(new Date()));
    if (params.get("view") !== "month") params.set("view", "week");
    router.replace(`/plan?${params.toString()}`);
  }, [router]);
  return <p>Loading the meal plan.</p>;
}
