"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { localIsoDate } from "@/domain/calendar";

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
