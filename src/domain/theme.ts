export const THEME_STORAGE_KEY = "recipes-theme";

/** Removed cookie. The boot script expires it so an old choice cannot linger. */
export const LEGACY_THEME_COOKIE = "larson-theme";

export const THEME_CHOICES = [
  { value: "system", label: "System" },
  { value: "paper", label: "Paper" },
  { value: "night", label: "Night" },
] as const;

export type ThemeChoice = (typeof THEME_CHOICES)[number]["value"];
export type ThemeName = Exclude<ThemeChoice, "system">;

export function parseThemeChoice(value: string | null | undefined): ThemeChoice {
  switch (value) {
    case "paper":
    case "night":
      return value;
    case "system":
    default:
      return "system";
  }
}

export function resolveTheme(choice: ThemeChoice, prefersDark: boolean): ThemeName {
  switch (choice) {
    case "paper":
    case "night":
      return choice;
    case "system":
      return prefersDark ? "night" : "paper";
    default: {
      const unreachable: never = choice;
      return unreachable;
    }
  }
}

export function themeBootScript(): string {
  const clearCookie = `${LEGACY_THEME_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`;
  return `(function(){var theme="paper";try{var stored=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)});var choice=stored==="paper"||stored==="night"?stored:"system";var dark=window.matchMedia("(prefers-color-scheme: dark)").matches;theme=choice==="system"?(dark?"night":"paper"):choice;}catch(e){}var root=document.documentElement;root.dataset.theme=theme;root.style.colorScheme=theme==="night"?"dark":"light";document.cookie=${JSON.stringify(clearCookie)};})();`;
}
