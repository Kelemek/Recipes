/**
 * @vitest-environment jsdom
 */
import { afterEach, describe, expect, test, vi } from "vitest";
import {
  blurActiveElement,
  closeDialogAfterBlur,
  isEditableElement,
  isIosWebKit,
  recoverIosViewport,
  recoverWindowViewport,
  shouldRecoverIosViewport,
  type ViewportRecoveryState,
} from "@/lib/ios-viewport";

const iphoneSafari = {
  userAgent:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
  platform: "iPhone",
  maxTouchPoints: 5,
};

const ipadDesktopUa = {
  userAgent:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15",
  platform: "MacIntel",
  maxTouchPoints: 5,
};

const desktopChrome = {
  userAgent:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  platform: "Win32",
  maxTouchPoints: 0,
};

const macSafari = {
  userAgent:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15",
  platform: "MacIntel",
  maxTouchPoints: 0,
};

function idleState(overrides: Partial<ViewportRecoveryState> = {}): ViewportRecoveryState {
  return {
    ios: true,
    editableFocused: false,
    visualViewportScale: 1,
    ...overrides,
  };
}

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe("isIosWebKit", () => {
  test("detects iPhone Safari and iPadOS desktop UA", () => {
    expect(isIosWebKit(iphoneSafari)).toBe(true);
    expect(isIosWebKit(ipadDesktopUa)).toBe(true);
  });

  test("rejects desktop Chrome and Mac Safari", () => {
    expect(isIosWebKit(desktopChrome)).toBe(false);
    expect(isIosWebKit(macSafari)).toBe(false);
  });
});

describe("shouldRecoverIosViewport", () => {
  test("recovers on idle iOS", () => {
    expect(shouldRecoverIosViewport(idleState())).toBe(true);
  });

  test("skips when the browser is not iOS", () => {
    expect(shouldRecoverIosViewport(idleState({ ios: false }))).toBe(false);
  });

  test("skips while an editable field is focused", () => {
    expect(shouldRecoverIosViewport(idleState({ editableFocused: true }))).toBe(false);
  });

  test("skips while the visual viewport is pinch-zoomed", () => {
    expect(shouldRecoverIosViewport(idleState({ visualViewportScale: 1.2 }))).toBe(false);
  });

  test("recovers when visualViewport is missing", () => {
    expect(shouldRecoverIosViewport(idleState({ visualViewportScale: null }))).toBe(true);
  });
});

describe("isEditableElement", () => {
  test("treats input, textarea, and contenteditable as editable", () => {
    const input = document.createElement("input");
    const textarea = document.createElement("textarea");
    const editable = document.createElement("div");
    editable.contentEditable = "true";
    const button = document.createElement("button");
    expect(isEditableElement(input)).toBe(true);
    expect(isEditableElement(textarea)).toBe(true);
    expect(isEditableElement(editable)).toBe(true);
    expect(isEditableElement(button)).toBe(false);
    expect(isEditableElement(null)).toBe(false);
  });
});

describe("recoverIosViewport", () => {
  test("nudges scroll position on idle iOS", () => {
    const scrollTo = vi.fn();
    const recovered = recoverIosViewport({
      identity: iphoneSafari,
      activeElement: document.body,
      visualViewportScale: 1,
      scrollX: 0,
      scrollY: 40,
      scrollTo,
    });
    expect(recovered).toBe(true);
    expect(scrollTo).toHaveBeenCalledWith(0, 40);
  });

  test("does not scroll while an input is focused", () => {
    const input = document.createElement("input");
    document.body.append(input);
    const scrollTo = vi.fn();
    const recovered = recoverIosViewport({
      identity: iphoneSafari,
      activeElement: input,
      visualViewportScale: 1,
      scrollX: 0,
      scrollY: 12,
      scrollTo,
    });
    expect(recovered).toBe(false);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  test("does not scroll on desktop", () => {
    const scrollTo = vi.fn();
    expect(
      recoverIosViewport({
        identity: desktopChrome,
        activeElement: document.body,
        visualViewportScale: 1,
        scrollX: 0,
        scrollY: 0,
        scrollTo,
      }),
    ).toBe(false);
    expect(scrollTo).not.toHaveBeenCalled();
  });
});

describe("blurActiveElement", () => {
  test("blurs the focused field", () => {
    const input = document.createElement("input");
    document.body.append(input);
    input.focus();
    expect(document.activeElement).toBe(input);
    blurActiveElement();
    expect(document.activeElement).not.toBe(input);
  });
});

describe("closeDialogAfterBlur", () => {
  test("blurs the focused field before closing the dialog", () => {
    const dialog = document.createElement("dialog");
    const input = document.createElement("input");
    dialog.append(input);
    document.body.append(dialog);
    dialog.open = true;
    input.focus();
    const order: string[] = [];
    const blur = input.blur.bind(input);
    input.blur = () => {
      order.push("blur");
      blur();
    };
    dialog.close = () => {
      order.push("close");
      dialog.open = false;
    };
    closeDialogAfterBlur(dialog);
    expect(order).toEqual(["blur", "close"]);
    expect(dialog.open).toBe(false);
  });

  test("still blurs when the dialog is already closed", () => {
    const dialog = document.createElement("dialog");
    const input = document.createElement("input");
    document.body.append(dialog, input);
    dialog.open = false;
    input.focus();
    const blur = vi.spyOn(input, "blur");
    const close = vi.fn();
    dialog.close = close;
    closeDialogAfterBlur(dialog);
    expect(blur).toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
  });
});

describe("recoverWindowViewport", () => {
  test("reads visualViewport scale from the window", () => {
    Object.defineProperty(window.navigator, "userAgent", {
      configurable: true,
      get: () => iphoneSafari.userAgent,
    });
    Object.defineProperty(window.navigator, "platform", { configurable: true, get: () => "iPhone" });
    Object.defineProperty(window.navigator, "maxTouchPoints", { configurable: true, get: () => 5 });
    Object.defineProperty(window, "visualViewport", { configurable: true, value: { scale: 1 } });
    const scrollTo = vi.fn();
    window.scrollTo = scrollTo as unknown as typeof window.scrollTo;
    expect(recoverWindowViewport(window)).toBe(true);
    expect(scrollTo).toHaveBeenCalled();
  });

  test("recovers when visualViewport is missing", () => {
    Object.defineProperty(window.navigator, "userAgent", {
      configurable: true,
      get: () => iphoneSafari.userAgent,
    });
    Object.defineProperty(window.navigator, "platform", { configurable: true, get: () => "iPhone" });
    Object.defineProperty(window.navigator, "maxTouchPoints", { configurable: true, get: () => 5 });
    Object.defineProperty(window, "visualViewport", { configurable: true, value: null });
    window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
    expect(recoverWindowViewport(window)).toBe(true);
  });
});
