/**
 * @vitest-environment jsdom
 */
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { IosViewportRecovery } from "@/components/ios-viewport-recovery";
import { KEYBOARD_DISMISS_MS } from "@/lib/ios-viewport";

let pathname = "/";

vi.mock("next/navigation", () => ({
  usePathname: () => pathname,
}));

const iphoneUa =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";

function setNavigator(identity: { userAgent: string; platform: string; maxTouchPoints: number }) {
  Object.defineProperty(window.navigator, "userAgent", { configurable: true, get: () => identity.userAgent });
  Object.defineProperty(window.navigator, "platform", { configurable: true, get: () => identity.platform });
  Object.defineProperty(window.navigator, "maxTouchPoints", {
    configurable: true,
    get: () => identity.maxTouchPoints,
  });
}

function mockVisualViewport(scale: number) {
  Object.defineProperty(window, "visualViewport", {
    configurable: true,
    value: { scale },
  });
}

beforeEach(() => {
  pathname = "/";
  vi.useFakeTimers();
  setNavigator({ userAgent: iphoneUa, platform: "iPhone", maxTouchPoints: 5 });
  mockVisualViewport(1);
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

describe("IosViewportRecovery", () => {
  test("nudges the viewport after an input blurs", () => {
    render(<IosViewportRecovery />);
    vi.mocked(window.scrollTo).mockClear();
    const input = document.createElement("input");
    document.body.append(input);
    input.focus();
    input.blur();
    expect(window.scrollTo).not.toHaveBeenCalled();
    vi.advanceTimersByTime(KEYBOARD_DISMISS_MS);
    expect(window.scrollTo).toHaveBeenCalled();
  });

  test("does not nudge while an input stays focused", () => {
    render(<IosViewportRecovery />);
    vi.mocked(window.scrollTo).mockClear();
    const input = document.createElement("input");
    document.body.append(input);
    input.focus();
    input.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    vi.advanceTimersByTime(KEYBOARD_DISMISS_MS);
    expect(window.scrollTo).not.toHaveBeenCalled();
  });

  test("nudges on pageshow, visible tab, and route change", () => {
    const view = render(<IosViewportRecovery />);
    vi.mocked(window.scrollTo).mockClear();
    window.dispatchEvent(new Event("pageshow"));
    expect(window.scrollTo).toHaveBeenCalledTimes(1);
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
    document.dispatchEvent(new Event("visibilitychange"));
    expect(window.scrollTo).toHaveBeenCalledTimes(2);
    pathname = "/grocery";
    view.rerender(<IosViewportRecovery />);
    expect(window.scrollTo).toHaveBeenCalledTimes(3);
  });

  test("ignores blur from a non-editable control and a hidden tab", () => {
    render(<IosViewportRecovery />);
    vi.mocked(window.scrollTo).mockClear();
    const button = document.createElement("button");
    document.body.append(button);
    button.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    vi.advanceTimersByTime(KEYBOARD_DISMISS_MS);
    expect(window.scrollTo).not.toHaveBeenCalled();
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
    expect(window.scrollTo).not.toHaveBeenCalled();
  });

  test("does nothing on desktop", () => {
    setNavigator({
      userAgent:
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      platform: "Win32",
      maxTouchPoints: 0,
    });
    render(<IosViewportRecovery />);
    window.dispatchEvent(new Event("pageshow"));
    vi.advanceTimersByTime(KEYBOARD_DISMISS_MS);
    expect(window.scrollTo).not.toHaveBeenCalled();
  });
});
