"use client";

import { useLayoutEffect } from "react";
import { installThemeListeners } from "@/components/theme-storage";

export function ThemeSync() {
  useLayoutEffect(() => {
    const stop = installThemeListeners();
    syncThemeColor();
    const observer = new MutationObserver(syncThemeColor);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => {
      stop();
      observer.disconnect();
    };
  }, []);
  return null;
}

function syncThemeColor() {
  const night = document.documentElement.dataset.theme === "night";
  const color = night ? "#1e1a15" : "#f6f1e7";
  let meta = document.querySelector('meta[name="theme-color"]');
  if (!(meta instanceof HTMLMetaElement)) {
    meta = document.createElement("meta");
    meta.setAttribute("name", "theme-color");
    document.head.append(meta);
  }
  meta.setAttribute("content", color);
}
