export const THEME_COOKIE = "larson-theme";

const THEME_MAX_AGE_SECONDS = 400 * 24 * 60 * 60;

export const THEMES = [
  { value: "paper", label: "Paper" },
  { value: "night", label: "Night" },
] as const;

export type ThemeName = (typeof THEMES)[number]["value"];

export function parseTheme(value: string | null | undefined): ThemeName {
  switch (value) {
    case "paper":
    case "night":
      return value;
    default:
      return "paper";
  }
}

export function themeCookie(theme: ThemeName): string {
  return `${THEME_COOKIE}=${theme}; Path=/; Max-Age=${THEME_MAX_AGE_SECONDS}; SameSite=Lax`;
}
