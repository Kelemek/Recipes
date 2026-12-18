"use client";

import { useState } from "react";
import { THEMES, themeCookie, type ThemeName } from "@/domain/theme";

function applyTheme(theme: ThemeName) {
  document.documentElement.dataset.theme = theme;
  document.cookie = themeCookie(theme);
}

export function ThemeSetting({ initialTheme }: { initialTheme: ThemeName }) {
  const [theme, setTheme] = useState(initialTheme);

  function choose(next: ThemeName) {
    setTheme(next);
    applyTheme(next);
  }

  return (
    <fieldset className="grid gap-2">
      <legend className="mb-1 text-[0.95rem] font-semibold">Theme</legend>
      {THEMES.map((choice) => (
        <label key={choice.value} className="flex items-center gap-2 font-normal">
          <input
            type="radio"
            name="theme"
            value={choice.value}
            checked={theme === choice.value}
            onChange={() => choose(choice.value)}
          />
          {choice.label}
        </label>
      ))}
    </fieldset>
  );
}
