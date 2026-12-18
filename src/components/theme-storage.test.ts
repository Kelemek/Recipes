import { afterEach, describe, expect, test, vi } from "vitest";
import { THEME_STORAGE_KEY } from "@/domain/theme";

type Media = {
  matches: boolean;
  addEventListener: (type: string, listener: () => void) => void;
  removeEventListener: (type: string, listener: () => void) => void;
  emit: () => void;
};

type Harness = {
  root: { dataset: { theme?: string }; style: { colorScheme: string } };
  store: Map<string, string>;
  media: Media;
  emitStorage: (key: string | null) => void;
};

function installHarness(stored: string | null, dark: boolean): Harness {
  const store = new Map<string, string>();
  if (stored !== null) store.set(THEME_STORAGE_KEY, stored);
  const mediaListeners = new Set<() => void>();
  const media: Media = {
    matches: dark,
    addEventListener: (_type, listener) => {
      mediaListeners.add(listener);
    },
    removeEventListener: (_type, listener) => {
      mediaListeners.delete(listener);
    },
    emit: () => {
      for (const listener of mediaListeners) listener();
    },
  };
  const storageListeners = new Set<(event: { key: string | null }) => void>();
  const root = { dataset: {} as { theme?: string }, style: { colorScheme: "" } };
  vi.stubGlobal("document", { documentElement: root });
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
      removeItem: (key: string) => {
        store.delete(key);
      },
    },
    matchMedia: () => media,
    addEventListener: (type: string, listener: (event: { key: string | null }) => void) => {
      if (type === "storage") storageListeners.add(listener);
    },
    removeEventListener: (type: string, listener: (event: { key: string | null }) => void) => {
      if (type === "storage") storageListeners.delete(listener);
    },
  });
  return {
    root,
    store,
    media,
    emitStorage: (key) => {
      for (const listener of storageListeners) listener({ key });
    },
  };
}

async function loadTheme() {
  vi.resetModules();
  return import("@/components/theme-storage");
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("theme listeners", () => {
  test("follows a system appearance change and ignores it after an explicit choice", async () => {
    const harness = installHarness(null, false);
    const { installThemeListeners } = await loadTheme();
    installThemeListeners();
    expect(harness.root.dataset.theme).toBe("paper");
    expect(harness.root.style.colorScheme).toBe("light");

    harness.media.matches = true;
    harness.media.emit();
    expect(harness.root.dataset.theme).toBe("night");
    expect(harness.root.style.colorScheme).toBe("dark");

    const { applyThemeChoice } = await import("@/components/theme-storage");
    applyThemeChoice("paper");
    harness.media.matches = true;
    harness.media.emit();
    expect(harness.root.dataset.theme).toBe("paper");
    expect(harness.root.style.colorScheme).toBe("light");
  });

  test("applies another tab's theme and ignores unrelated storage keys", async () => {
    const harness = installHarness("night", false);
    const { installThemeListeners } = await loadTheme();
    installThemeListeners();
    expect(harness.root.dataset.theme).toBe("night");

    harness.emitStorage("recipes-page-size");
    expect(harness.root.dataset.theme).toBe("night");

    harness.store.set(THEME_STORAGE_KEY, "paper");
    harness.emitStorage(THEME_STORAGE_KEY);
    expect(harness.root.dataset.theme).toBe("paper");
    expect(harness.root.style.colorScheme).toBe("light");

    harness.store.delete(THEME_STORAGE_KEY);
    harness.media.matches = true;
    harness.emitStorage(null);
    expect(harness.root.dataset.theme).toBe("night");
    expect(harness.root.style.colorScheme).toBe("dark");
  });

  test("system clears the saved choice and night keeps it", async () => {
    const harness = installHarness("night", true);
    const { applyThemeChoice } = await loadTheme();
    applyThemeChoice("system");
    expect(harness.store.has(THEME_STORAGE_KEY)).toBe(false);
    expect(harness.root.dataset.theme).toBe("night");

    applyThemeChoice("paper");
    expect(harness.store.get(THEME_STORAGE_KEY)).toBe("paper");
    expect(harness.root.dataset.theme).toBe("paper");
    expect(harness.root.style.colorScheme).toBe("light");
  });
});
