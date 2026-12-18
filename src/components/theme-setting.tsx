"use client";

import { useSyncExternalStore } from "react";
import { applyThemeChoice, readThemeChoice, subscribeTheme } from "@/components/theme-storage";
import { THEME_CHOICES, type ThemeChoice } from "@/domain/theme";

function serverChoice(): ThemeChoice {
  return "system";
}

export function ThemeSetting() {
  const choice = useSyncExternalStore(subscribeTheme, readThemeChoice, serverChoice);

  return (
    <fieldset className="grid gap-2">
      <legend className="mb-1 text-[0.95rem] font-semibold">Theme</legend>
      {THEME_CHOICES.map((option) => (
        <label key={option.value} className="flex items-center gap-2 font-normal">
          <input
            type="radio"
            name="theme"
            value={option.value}
            checked={choice === option.value}
            onChange={() => applyThemeChoice(option.value)}
          />
          {option.label}
        </label>
      ))}
    </fieldset>
  );
}
