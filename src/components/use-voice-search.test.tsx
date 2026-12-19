/**
 * @vitest-environment jsdom
 */
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { useVoiceSearch } from "@/components/use-voice-search";
import { resetSpeechRecognitionActivity, VOICE_START_TIMEOUT_MS } from "@/domain/speech-recognition";
import { resetVoiceSearchController } from "@/domain/voice-search-controller";

type ResultEvent = {
  resultIndex: number;
  results: { length: number; 0: { isFinal: boolean; length: number; 0: { transcript: string } } };
};

class FakeRecognition {
  static instances: FakeRecognition[] = [];
  continuous = false;
  interimResults = false;
  lang = "";
  maxAlternatives = 1;
  onstart: (() => void) | null = null;
  onend: (() => void) | null = null;
  onerror: ((event: { error: string }) => void) | null = null;
  onresult: ((event: ResultEvent) => void) | null = null;
  started = false;

  constructor() {
    FakeRecognition.instances.push(this);
  }

  start() {
    this.started = true;
    this.onstart?.();
  }

  stop() {
    this.finish();
  }

  abort() {
    this.finish("aborted");
  }

  finish(error?: string) {
    if (error) this.onerror?.({ error });
    this.onend?.();
  }

  hear(transcript: string, isFinal: boolean) {
    this.onresult?.({
      resultIndex: 0,
      results: { length: 1, 0: { isFinal, length: 1, 0: { transcript } } },
    });
  }
}

class HeldEndRecognition extends FakeRecognition {
  abort() {
    this.onerror?.({ error: "aborted" });
  }

  stop() {
    // End stays held until the test releases it.
  }
}

function VoiceProbe({
  value: initialValue,
  onChange,
  commitInterim = true,
}: {
  value: string;
  onChange: (next: string) => void;
  commitInterim?: boolean;
}) {
  const [value, setValue] = useState(initialValue);
  const voice = useVoiceSearch({
    value,
    commitInterim,
    onChange: (next) => {
      setValue(next);
      onChange(next);
    },
  });
  return (
    <div>
      <p>{voice.listening ? "listening" : "idle"}</p>
      <p>{voice.status ?? "no-status"}</p>
      <button type="button" onClick={voice.toggleListening}>
        Mic
      </button>
      <input aria-label="Voice field" {...voice.inputProps} />
    </div>
  );
}

beforeEach(() => {
  FakeRecognition.instances = [];
  Object.defineProperty(window, "SpeechRecognition", { configurable: true, value: FakeRecognition });
  resetVoiceSearchController();
  resetSpeechRecognitionActivity();
});

afterEach(() => {
  cleanup();
  resetVoiceSearchController();
  resetSpeechRecognitionActivity();
  Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
  Object.defineProperty(window.navigator, "userAgent", {
    configurable: true,
    get: () => "Mozilla/5.0",
  });
  Reflect.deleteProperty(window, "speechSynthesis");
  Reflect.deleteProperty(window, "SpeechSynthesisUtterance");
  vi.useRealTimers();
});

describe("useVoiceSearch", () => {
  test("keeps the next listen alive when the previous session ends late", async () => {
    const user = userEvent.setup();
    const changes: string[] = [];
    Object.defineProperty(window, "SpeechRecognition", { configurable: true, value: HeldEndRecognition });
    render(<VoiceProbe value="" onChange={(next) => changes.push(next)} />);

    await user.click(screen.getByRole("button", { name: "Mic" }));
    expect(screen.getByText("listening")).toBeTruthy();
    const first = FakeRecognition.instances[0];
    act(() => {
      first?.hear("soup", true);
    });

    await user.click(screen.getByRole("button", { name: "Mic" }));
    expect(screen.getByText("idle")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Mic" }));
    expect(screen.getByText("listening")).toBeTruthy();
    act(() => {
      first?.finish();
    });

    expect(screen.getByText("listening")).toBeTruthy();
    act(() => {
      FakeRecognition.instances.at(-1)?.hear("stew", true);
    });
    expect(changes).toContain("stew");
    expect(screen.getByText("listening")).toBeTruthy();
  });

  test("keeps typed text when a stopped session still delivers a late transcript", async () => {
    const user = userEvent.setup();
    const changes: string[] = [];
    Object.defineProperty(window, "SpeechRecognition", { configurable: true, value: HeldEndRecognition });
    render(<VoiceProbe value="" onChange={(next) => changes.push(next)} />);

    await user.click(screen.getByRole("button", { name: "Mic" }));
    await user.click(screen.getByRole("button", { name: "Mic" }));
    await user.type(screen.getByLabelText("Voice field"), "oats");
    act(() => {
      FakeRecognition.instances[0]?.hear("soup", true);
      FakeRecognition.instances[0]?.finish();
    });

    expect(changes.at(-1)).toBe("oats");
    expect(changes).not.toContain("soup");
  });

  test("stops a listen that never starts talking", async () => {
    vi.useFakeTimers();
    class SilentRecognition extends FakeRecognition {
      start() {
        this.started = true;
      }
    }
    Object.defineProperty(window, "SpeechRecognition", { configurable: true, value: SilentRecognition });
    render(<VoiceProbe value="" onChange={() => undefined} />);

    fireEvent.click(screen.getByRole("button", { name: "Mic" }));
    expect(screen.getByText("listening")).toBeTruthy();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(VOICE_START_TIMEOUT_MS);
    });
    expect(screen.getByText("idle")).toBeTruthy();
    expect(screen.getByText(/timed out/i)).toBeTruthy();
    vi.useRealTimers();
  });

  test("keeps a search preview when recognition ends without a final result", async () => {
    const user = userEvent.setup();
    const changes: string[] = [];
    render(<VoiceProbe value="" commitInterim={false} onChange={(next) => changes.push(next)} />);

    await user.click(screen.getByRole("button", { name: "Mic" }));
    act(() => {
      FakeRecognition.instances[0]?.hear("chicken soup", false);
    });
    expect(screen.getByLabelText("Voice field")).toHaveProperty("value", "chicken soup");

    act(() => {
      FakeRecognition.instances[0]?.finish();
    });
    expect(changes).toContain("chicken soup");
    expect(screen.getByLabelText("Voice field")).toHaveProperty("value", "chicken soup");
  });

  test("starts listening again when the browser rejects an immediate restart", async () => {
    const user = userEvent.setup();
    class BusyThenReadyRecognition extends FakeRecognition {
      start() {
        if (FakeRecognition.instances.length === 1) {
          throw new DOMException("recognition has already started", "InvalidStateError");
        }
        super.start();
      }
    }
    Object.defineProperty(window, "SpeechRecognition", {
      configurable: true,
      value: BusyThenReadyRecognition,
    });
    render(<VoiceProbe value="" onChange={() => undefined} />);

    await user.click(screen.getByRole("button", { name: "Mic" }));
    await waitFor(() => expect(FakeRecognition.instances.length).toBeGreaterThan(1));
    expect(screen.getByText("listening")).toBeTruthy();
    expect(screen.getByText("Listening…")).toBeTruthy();
    expect(screen.queryByText(/did not work/i)).toBeNull();
  });

  test("hears a second phrase on the same field after the first listen ends", async () => {
    const user = userEvent.setup();
    const changes: string[] = [];
    render(<VoiceProbe value="" onChange={(next) => changes.push(next)} />);

    await user.click(screen.getByRole("button", { name: "Mic" }));
    act(() => {
      FakeRecognition.instances[0]?.hear("soup", true);
      FakeRecognition.instances[0]?.finish();
    });
    expect(screen.getByText("idle")).toBeTruthy();
    expect(changes).toContain("soup");

    await user.click(screen.getByRole("button", { name: "Mic" }));
    expect(screen.getByText("listening")).toBeTruthy();
    act(() => {
      FakeRecognition.instances.at(-1)?.hear("stew", true);
    });
    expect(changes).toContain("stew");
    expect(screen.getByLabelText("Voice field")).toHaveProperty("value", "stew");
  });

  test("keeps the second listen alive when the first session ends twice", async () => {
    const user = userEvent.setup();
    render(<VoiceProbe value="" onChange={() => undefined} />);

    await user.click(screen.getByRole("button", { name: "Mic" }));
    act(() => {
      FakeRecognition.instances[0]?.hear("soup", true);
      FakeRecognition.instances[0]?.finish();
    });
    expect(screen.getByText("idle")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Mic" }));
    expect(screen.getByText("listening")).toBeTruthy();
    act(() => {
      FakeRecognition.instances[0]?.finish();
    });
    expect(screen.getByText("listening")).toBeTruthy();
    act(() => {
      FakeRecognition.instances.at(-1)?.hear("stew", true);
    });
    expect(screen.getByLabelText("Voice field")).toHaveProperty("value", "stew");
  });

  test("hears a second phrase after the field remounts following a finished listen", async () => {
    const user = userEvent.setup();
    const first = render(<VoiceProbe value="" onChange={() => undefined} />);

    await user.click(screen.getByRole("button", { name: "Mic" }));
    act(() => {
      FakeRecognition.instances[0]?.hear("soup", true);
      FakeRecognition.instances[0]?.finish();
    });
    expect(screen.getByText("idle")).toBeTruthy();

    first.unmount();
    render(<VoiceProbe value="" onChange={() => undefined} />);
    await user.click(screen.getByRole("button", { name: "Mic" }));
    expect(screen.getByText("listening")).toBeTruthy();
    act(() => {
      FakeRecognition.instances.at(-1)?.hear("stew", true);
    });
    expect(screen.getByLabelText("Voice field")).toHaveProperty("value", "stew");
  });

  test("starts listening again after the field remounts on another page", async () => {
    const user = userEvent.setup();
    const first = render(<VoiceProbe value="" onChange={() => undefined} />);

    await user.click(screen.getByRole("button", { name: "Mic" }));
    expect(screen.getByText("listening")).toBeTruthy();
    act(() => {
      FakeRecognition.instances[0]?.hear("soup", true);
    });

    first.unmount();
    render(<VoiceProbe value="" onChange={() => undefined} />);
    await user.click(screen.getByRole("button", { name: "Mic" }));
    expect(screen.getByText("listening")).toBeTruthy();
    expect(FakeRecognition.instances.length).toBeGreaterThan(1);
    act(() => {
      FakeRecognition.instances.at(-1)?.hear("stew", true);
    });
    expect(screen.getByLabelText("Voice field")).toHaveProperty("value", "stew");
  });

  test("starts a new listen after the browser kills recognition while the tab is hidden", async () => {
    const user = userEvent.setup();
    class SilentKillRecognition extends FakeRecognition {
      stop() {}
      abort() {}
    }
    Object.defineProperty(window, "SpeechRecognition", {
      configurable: true,
      value: SilentKillRecognition,
    });
    render(<VoiceProbe value="" onChange={() => undefined} />);

    await user.click(screen.getByRole("button", { name: "Mic" }));
    expect(screen.getByText("listening")).toBeTruthy();

    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });

    expect(screen.getByText("idle")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Mic" }));
    expect(screen.getByText("listening")).toBeTruthy();
    expect(FakeRecognition.instances.length).toBeGreaterThan(1);
  });

  test("retries a listen that dies while the previous tab session is still ending", async () => {
    const user = userEvent.setup();
    let ending = false;
    class BusyUntilEndRecognition extends FakeRecognition {
      start() {
        if (ending) {
          this.started = true;
          queueMicrotask(() => this.onend?.());
          return;
        }
        super.start();
      }

      abort() {
        ending = true;
        window.setTimeout(() => {
          ending = false;
          this.onend?.();
        }, 800);
      }

      stop() {
        this.abort();
      }
    }
    Object.defineProperty(window, "SpeechRecognition", {
      configurable: true,
      value: BusyUntilEndRecognition,
    });
    const first = render(<VoiceProbe value="" onChange={() => undefined} />);

    await user.click(screen.getByRole("button", { name: "Mic" }));
    expect(screen.getByText("listening")).toBeTruthy();
    first.unmount();

    render(<VoiceProbe value="" onChange={() => undefined} />);
    await user.click(screen.getByRole("button", { name: "Mic" }));
    await waitFor(
      () => {
        expect(screen.getByText("listening")).toBeTruthy();
        FakeRecognition.instances.at(-1)?.hear("stew", true);
        expect(screen.getByLabelText("Voice field")).toHaveProperty("value", "stew");
      },
      { timeout: 2000 },
    );
  });

  test("starts later iPhone listens after a short spoken wake", async () => {
    const user = userEvent.setup();
    const spoken: { text: string; volume: number }[] = [];
    Object.defineProperty(window.navigator, "userAgent", {
      configurable: true,
      get: () => "Mozilla/5.0 (iPhone; CPU iPhone OS 27_0 like Mac OS X)",
    });
    Object.defineProperty(window, "SpeechSynthesisUtterance", {
      configurable: true,
      value: class {
        text: string;
        volume = 1;
        rate = 1;
        lang = "";
        onend: (() => void) | null = null;
        onerror: (() => void) | null = null;
        constructor(text: string) {
          this.text = text;
        }
      },
    });
    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      value: {
        cancel() {},
        speak(utterance: { text: string; volume: number; onend?: (() => void) | null }) {
          spoken.push({ text: utterance.text, volume: utterance.volume });
          utterance.onend?.();
        },
      },
    });
    render(<VoiceProbe value="" onChange={() => undefined} />);

    await user.click(screen.getByRole("button", { name: "Mic" }));
    expect(spoken).toEqual([]);
    act(() => {
      FakeRecognition.instances[0]?.hear("soup", true);
      FakeRecognition.instances[0]?.finish();
    });
    expect(screen.getByText("idle")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Mic" }));
    await waitFor(() => expect(screen.getByText("listening")).toBeTruthy());
    expect(spoken).toEqual([{ text: "OK", volume: 1 }]);
    expect(FakeRecognition.instances.length).toBeGreaterThan(1);
    act(() => {
      FakeRecognition.instances.at(-1)?.hear("stew", true);
    });
    expect(screen.getByLabelText("Voice field")).toHaveProperty("value", "stew");
  });

  test("lets an iPhone listen end without cutting the recognition session", async () => {
    const user = userEvent.setup();
    const stopped: FakeRecognition[] = [];
    class TrackingRecognition extends FakeRecognition {
      stop() {
        stopped.push(this);
        super.stop();
      }

      abort() {
        stopped.push(this);
        super.abort();
      }
    }
    Object.defineProperty(window.navigator, "userAgent", {
      configurable: true,
      get: () => "Mozilla/5.0 (iPhone; CPU iPhone OS 27_0 like Mac OS X)",
    });
    Object.defineProperty(window, "SpeechRecognition", {
      configurable: true,
      value: TrackingRecognition,
    });
    render(<VoiceProbe value="" onChange={() => undefined} />);

    await user.click(screen.getByRole("button", { name: "Mic" }));
    await user.click(screen.getByRole("button", { name: "Mic" }));
    expect(screen.getByText("idle")).toBeTruthy();
    expect(stopped).toEqual([]);
    act(() => {
      FakeRecognition.instances[0]?.hear("late", true);
      FakeRecognition.instances[0]?.finish();
    });
    expect(screen.getByLabelText("Voice field")).toHaveProperty("value", "");
    expect(screen.getByText("idle")).toBeTruthy();
  });
});
