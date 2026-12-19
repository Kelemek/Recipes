/**
 * @vitest-environment jsdom
 */
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import {
  AskBasilButton,
  basilEyesFollowPointer,
  clampEyeOffset,
} from "@/components/ask-basil-button";

function mockMatchMedia({ reducedMotion }: { reducedMotion: boolean }) {
  const listeners = new Map<string, Set<() => void>>();

  window.matchMedia = ((query: string) => {
    const matches = query.includes("prefers-reduced-motion") ? reducedMotion : false;
    const queryListeners = listeners.get(query) ?? new Set();
    listeners.set(query, queryListeners);
    return {
      matches,
      media: query,
      onchange: null,
      addEventListener: (_type: string, listener: () => void) => {
        queryListeners.add(listener);
      },
      removeEventListener: (_type: string, listener: () => void) => {
        queryListeners.delete(listener);
      },
      addListener: (listener: () => void) => {
        queryListeners.add(listener);
      },
      removeListener: (listener: () => void) => {
        queryListeners.delete(listener);
      },
      dispatchEvent: () => false,
    };
  }) as unknown as typeof window.matchMedia;
}

function installAnimationFrames() {
  let nextId = 1;
  const callbacks = new Map<number, FrameRequestCallback>();
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    const id = nextId;
    nextId += 1;
    callbacks.set(id, callback);
    return id;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => {
    callbacks.delete(id);
  });
  return {
    flush(frames = 30) {
      for (let i = 0; i < frames; i += 1) {
        const pending = [...callbacks.values()];
        callbacks.clear();
        for (const callback of pending) callback(i * 16);
      }
    },
  };
}

function eyeGroup(link: HTMLElement): Element {
  const group = link.querySelector("[data-basil-eyes]");
  if (!group) throw new Error("missing eye group");
  return group;
}

function blinkGroup(link: HTMLElement): Element {
  const group = eyeGroup(link).querySelector("g");
  if (!group) throw new Error("missing blink group");
  return group;
}

function mockButtonBox(link: HTMLElement) {
  vi.spyOn(link, "getBoundingClientRect").mockReturnValue({
    x: 100,
    y: 100,
    left: 100,
    top: 100,
    right: 156,
    bottom: 156,
    width: 56,
    height: 56,
    toJSON: () => ({}),
  });
}

async function movePointer(
  clientX: number,
  clientY: number,
  {
    pointerType = "mouse",
    target = window,
  }: {
    pointerType?: string;
    target?: EventTarget;
  } = {},
) {
  await act(async () => {
    target.dispatchEvent(
      new PointerEvent("pointermove", { clientX, clientY, pointerType, bubbles: true }),
    );
  });
}

function touchAt(clientX: number, clientY: number, target: EventTarget) {
  const touch = { identifier: 1, target, clientX, clientY };
  for (const type of ["touchstart", "touchmove"] as const) {
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, "touches", { value: [touch] });
    Object.defineProperty(event, "changedTouches", { value: [touch] });
    target.dispatchEvent(event);
  }
}

async function moveTouch(clientX: number, clientY: number, target: EventTarget) {
  await act(async () => {
    touchAt(clientX, clientY, target);
  });
}

function mountFooterTab() {
  const nav = document.createElement("nav");
  nav.setAttribute("aria-label", "Sections");
  const tab = document.createElement("a");
  tab.href = "/";
  tab.textContent = "Recipes";
  nav.append(tab);
  document.body.append(nav);
  return tab;
}

afterEach(() => {
  cleanup();
  document.querySelector('nav[aria-label="Sections"]')?.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("clampEyeOffset", () => {
  test("returns the origin when the pointer is on the button center", () => {
    expect(clampEyeOffset(0, 0)).toEqual({ x: 0, y: 0 });
  });

  test("passes a short vector through unchanged", () => {
    expect(clampEyeOffset(3, 4)).toEqual({ x: 3, y: 4 });
  });

  test("clamps a far right or down vector to the shorter travel", () => {
    expect(clampEyeOffset(100, 0)).toEqual({ x: 28, y: 0 });
    expect(clampEyeOffset(0, 100)).toEqual({ x: 0, y: 28 });
  });

  test("lets the eyes travel farther left and up than right and down", () => {
    expect(clampEyeOffset(-100, 0)).toEqual({ x: -72, y: 0 });
    expect(clampEyeOffset(0, -100)).toEqual({ x: 0, y: -60 });
    const upLeft = clampEyeOffset(-100, -100);
    expect(upLeft.x).toBeLessThan(-28);
    expect(upLeft.y).toBeLessThan(-28);
    expect(upLeft.x).toBeGreaterThanOrEqual(-72);
    expect(upLeft.y).toBeGreaterThanOrEqual(-60);
  });
});

describe("basilEyesFollowPointer", () => {
  test("follows when motion is allowed", () => {
    expect(basilEyesFollowPointer({ reducedMotion: false })).toBe(true);
  });

  test("stays still when motion is reduced", () => {
    expect(basilEyesFollowPointer({ reducedMotion: true })).toBe(false);
  });
});

describe("AskBasilButton", () => {
  test("opens Basil in a new tab from a named avatar link", () => {
    mockMatchMedia({ reducedMotion: false });
    render(<AskBasilButton />);
    const link = screen.getByRole("link", { name: "Ask Basil" });
    expect(link.getAttribute("href")).toBe("https://x.ai/bot/agent/b176431e-4bf7-4fb9-9285-2db64f123118");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    expect(link.getAttribute("aria-label")).toBe("Ask Basil");
    expect(link.getAttribute("title")).toBe("Ask Basil");
    const avatar = link.querySelector("svg");
    expect(avatar).toBeTruthy();
    expect(avatar?.getAttribute("viewBox")).toBe("0 0 512 512");
    expect(avatar?.getAttribute("aria-hidden")).toBe("true");
    expect(link.querySelector("img")).toBeNull();
  });

  test("clips the named link to Basil's teal body without a black disc", () => {
    mockMatchMedia({ reducedMotion: false });
    render(<AskBasilButton />);
    const link = screen.getByRole("link", { name: "Ask Basil" });
    const classes = link.className.split(/\s+/);
    expect(classes).not.toContain("rounded-full");
    expect(classes).not.toContain("border");
    expect(classes).not.toContain("bg-card");
    const avatar = link.querySelector("svg");
    expect(avatar).toBeTruthy();
    expect(avatar?.querySelector("circle")).toBeNull();
    const clip = avatar?.querySelector("clipPath#ask-basil-silhouette");
    expect(clip).toBeTruthy();
    const clipBody = clip?.querySelector("path");
    const body = avatar?.querySelector("path");
    expect(clipBody?.getAttribute("d")).toBeTruthy();
    expect(clipBody?.getAttribute("d")).toBe(body?.getAttribute("d"));
    const clipped = avatar?.querySelector('[clip-path="url(#ask-basil-silhouette)"]');
    expect(clipped).toBeTruthy();
    expect(clipped?.querySelector('circle[fill="#000"]')).toBeNull();
    expect(clipped?.querySelector("path")).toBeTruthy();
    expect(clipped?.querySelector("[data-basil-eyes]")).toBeTruthy();
  });

  test("moves the eye group toward a coarse touch pointer", async () => {
    mockMatchMedia({ reducedMotion: false });
    const frames = installAnimationFrames();
    render(<AskBasilButton />);
    const link = screen.getByRole("link", { name: "Ask Basil" });
    mockButtonBox(link);
    await movePointer(220, 128, { pointerType: "touch", target: link });
    await act(async () => {
      frames.flush();
    });
    const transform = eyeGroup(link).getAttribute("transform") ?? "";
    expect(transform).not.toBe("translate(0 0)");
    const moved = /^translate\(([-\d.]+) ([-\d.]+)\)$/.exec(transform);
    expect(Number(moved?.[1])).toBeGreaterThan(0);
    expect(Number(moved?.[2])).toBe(0);
  });

  test("moves the eye group toward a touch on a footer tab", async () => {
    mockMatchMedia({ reducedMotion: false });
    const frames = installAnimationFrames();
    render(<AskBasilButton />);
    const link = screen.getByRole("link", { name: "Ask Basil" });
    mockButtonBox(link);
    const tab = mountFooterTab();
    await moveTouch(40, 200, tab);
    await act(async () => {
      frames.flush();
    });
    const transform = eyeGroup(link).getAttribute("transform") ?? "";
    expect(transform).not.toBe("translate(0 0)");
    const moved = /^translate\(([-\d.]+) ([-\d.]+)\)$/.exec(transform);
    expect(Number(moved?.[1])).toBeLessThan(0);
    expect(Number(moved?.[2])).toBeGreaterThan(0);
  });

  test("moves the eye group toward a document touch", async () => {
    mockMatchMedia({ reducedMotion: false });
    const frames = installAnimationFrames();
    render(<AskBasilButton />);
    const link = screen.getByRole("link", { name: "Ask Basil" });
    mockButtonBox(link);
    await moveTouch(40, 40, document);
    await act(async () => {
      frames.flush();
    });
    const transform = eyeGroup(link).getAttribute("transform") ?? "";
    expect(transform).not.toBe("translate(0 0)");
    const moved = /^translate\(([-\d.]+) ([-\d.]+)\)$/.exec(transform);
    expect(Number(moved?.[1])).toBeLessThan(0);
    expect(Number(moved?.[2])).toBeLessThan(0);
  });

  test("leaves the eyes at rest when motion is reduced", async () => {
    mockMatchMedia({ reducedMotion: true });
    const frames = installAnimationFrames();
    render(<AskBasilButton />);
    const link = screen.getByRole("link", { name: "Ask Basil" });
    mockButtonBox(link);
    await movePointer(220, 128, { pointerType: "touch", target: link });
    await act(async () => {
      frames.flush();
    });
    expect(eyeGroup(link).getAttribute("transform")).toBe("translate(0 0)");
  });

  test("moves the eye group toward a fine pointer", async () => {
    mockMatchMedia({ reducedMotion: false });
    const frames = installAnimationFrames();
    render(<AskBasilButton />);
    const link = screen.getByRole("link", { name: "Ask Basil" });
    mockButtonBox(link);
    await movePointer(220, 128);
    await act(async () => {
      frames.flush();
    });
    const transform = eyeGroup(link).getAttribute("transform") ?? "";
    expect(transform).not.toBe("translate(0 0)");
    const moved = /^translate\(([-\d.]+) ([-\d.]+)\)$/.exec(transform);
    expect(Number(moved?.[1])).toBeGreaterThan(0);
    expect(Number(moved?.[2])).toBe(0);
  });

  test("looks farther left and up than right and down", async () => {
    mockMatchMedia({ reducedMotion: false });
    const frames = installAnimationFrames();
    render(<AskBasilButton />);
    const link = screen.getByRole("link", { name: "Ask Basil" });
    mockButtonBox(link);

    await movePointer(220, 128);
    await act(async () => {
      frames.flush();
    });
    const right = /^translate\(([-\d.]+) ([-\d.]+)\)$/.exec(
      eyeGroup(link).getAttribute("transform") ?? "",
    );

    await movePointer(36, 128);
    await act(async () => {
      frames.flush();
    });
    const left = /^translate\(([-\d.]+) ([-\d.]+)\)$/.exec(
      eyeGroup(link).getAttribute("transform") ?? "",
    );

    await movePointer(128, 220);
    await act(async () => {
      frames.flush();
    });
    const down = /^translate\(([-\d.]+) ([-\d.]+)\)$/.exec(
      eyeGroup(link).getAttribute("transform") ?? "",
    );

    await movePointer(128, 36);
    await act(async () => {
      frames.flush();
    });
    const up = /^translate\(([-\d.]+) ([-\d.]+)\)$/.exec(
      eyeGroup(link).getAttribute("transform") ?? "",
    );

    expect(Math.abs(Number(left?.[1]))).toBeGreaterThan(Math.abs(Number(right?.[1])));
    expect(Math.abs(Number(up?.[2]))).toBeGreaterThan(Math.abs(Number(down?.[2])));
  });

  test("blinks on a coarse pointer when motion is allowed", async () => {
    mockMatchMedia({ reducedMotion: false });
    vi.spyOn(Math, "random").mockReturnValue(0);
    vi.useFakeTimers();
    render(<AskBasilButton />);
    const link = screen.getByRole("link", { name: "Ask Basil" });
    expect(blinkGroup(link).getAttribute("transform")).toBeNull();
    await act(async () => {
      vi.advanceTimersByTime(4000);
    });
    expect(blinkGroup(link).getAttribute("transform")).toContain("scale(1 0.08)");
  });

  test("does not blink when motion is reduced", async () => {
    mockMatchMedia({ reducedMotion: true });
    vi.spyOn(Math, "random").mockReturnValue(0);
    vi.useFakeTimers();
    render(<AskBasilButton />);
    const link = screen.getByRole("link", { name: "Ask Basil" });
    await act(async () => {
      vi.advanceTimersByTime(8000);
    });
    expect(blinkGroup(link).getAttribute("transform")).toBeNull();
  });
});
