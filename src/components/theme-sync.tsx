"use client";

import { useLayoutEffect } from "react";
import { installThemeListeners } from "@/components/theme-storage";

export function ThemeSync() {
  useLayoutEffect(() => installThemeListeners(), []);
  return null;
}
