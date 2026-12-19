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

type MediaController = {
  setFine: (matches: boolean) => void;
  setReduced: (matches: boolean) => void;
};

function mockMatchMedia({
  pointerFine,
  reducedMotion,
}: {
  pointerFine: boolean;
  reducedMotion: boolean;
}): MediaController {
  let fine = pointerFine;
  let reduced = reducedMotion;
  const listeners = new Map<string, Set<() => void>>();

  window.matchMedia = ((query: string) => {
    const matches = query.includes("pointer: fine")
      ? fine
      : query.includes("prefers-reduced-motion")
        ? reduced
        : false;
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

  return {
    setFine: (matches) => {
      fine = matches;
    },
    setReduced: (matches) => {
      reduced = matches;
    },
  };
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

function eyeGroup(link: HTMLElement): SVGGElement {
  const group = link.querySelector("[data-basil-eyes]");
  if (!(group instanceof SVGGElement) && group?.namespaceURI !== "http://www.w3.org/2000/svg") {
    throw new Error("missing eye group");
  }
  return group as SVGGElement;
}

function blinkGroup(link: HTMLElement): SVGGElement {
  const group = eyeGroup(link).querySelector("g");
  if (!(group instanceof SVGGElement) && group?.namespaceURI !== "http://www.w3.org/2000/svg") {
    throw new Error("missing blink group");
  }
  return group as SVGGElement;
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

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("clampEyeOffset", () => {
  test("returns the origin when the pointer is on the button center", () => {
    expect(clampEyeOffset(0, 0, 14)).toEqual({ x: 0, y: 0 });
  });

  test("passes a short vector through unchanged", () => {
    expect(clampEyeOffset(3, 4, 14)).toEqual({ x: 3, y: 4 });
  });

  test("clamps a far vector to the max travel", () => {
    expect(clampEyeOffset(30, 40, 10)).toEqual({ x: 6, y: 8 });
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
    mockMatchMedia({ pointerFine: false, reducedMotion: false });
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
    mockMatchMedia({ pointerFine: false, reducedMotion: false });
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
    mockMatchMedia({ pointerFine: false, reducedMotion: false });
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

  test("leaves the eyes at rest when motion is reduced", async () => {
    mockMatchMedia({ pointerFine: true, reducedMotion: true });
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
    mockMatchMedia({ pointerFine: true, reducedMotion: false });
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

  test("blinks on a coarse pointer when motion is allowed", async () => {
    mockMatchMedia({ pointerFine: false, reducedMotion: false });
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
    mockMatchMedia({ pointerFine: false, reducedMotion: true });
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
