"use client";

import { useSyncExternalStore } from "react";
import { localIsoDate } from "@/domain/calendar";

function subscribe(onChange: () => void) {
  const id = window.setInterval(onChange, 60_000);
  return () => window.clearInterval(id);
}

function clientToday(): string | null {
  return localIsoDate(new Date());
}

function serverToday(): string | null {
  return null;
}

export function useLocalToday(): string | null {
  return useSyncExternalStore(subscribe, clientToday, serverToday);
}
