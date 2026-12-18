import {
  parseThemeChoice,
  resolveTheme,
  THEME_STORAGE_KEY,
  type ThemeChoice,
} from "@/domain/theme";

const listeners = new Set<() => void>();

/** Used when this tab cannot write local storage. Other tabs still read storage. */
let sessionChoice: ThemeChoice | null = null;

function notify(): void {
  for (const listener of listeners) listener();
}

export function subscribeTheme(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function readThemeChoice(): ThemeChoice {
  if (sessionChoice !== null) return sessionChoice;
  try {
    return parseThemeChoice(window.localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return "system";
  }
}

function prefersDark(): boolean {
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

function paint(choice: ThemeChoice, dark: boolean): void {
  const theme = resolveTheme(choice, dark);
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.style.colorScheme = theme === "night" ? "dark" : "light";
}

export function applyThemeChoice(choice: ThemeChoice): void {
  sessionChoice = choice;
  try {
    if (choice === "system") window.localStorage.removeItem(THEME_STORAGE_KEY);
    else window.localStorage.setItem(THEME_STORAGE_KEY, choice);
  } catch {
    // This tab keeps the choice in memory.
  }
  paint(choice, prefersDark());
  notify();
}

export function installThemeListeners(): () => void {
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  const paintCurrent = () => paint(readThemeChoice(), media.matches);
  const onMedia = () => {
    if (readThemeChoice() === "system") paintCurrent();
  };
  const onStorage = (event: StorageEvent) => {
    if (event.key !== null && event.key !== THEME_STORAGE_KEY) return;
    sessionChoice = null;
    paintCurrent();
    notify();
  };
  paintCurrent();
  media.addEventListener("change", onMedia);
  window.addEventListener("storage", onStorage);
  return () => {
    media.removeEventListener("change", onMedia);
    window.removeEventListener("storage", onStorage);
  };
}
