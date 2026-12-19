import { afterEach, describe, expect, test, vi } from "vitest";
import {
  createVoiceSearchSession,
  isAppleTouchBrowser,
  mapSpeechError,
  primeAppleSpeechCapture,
  readTranscript,
  resetSpeechRecognitionActivity,
  speechErrorUserMessage,
  speechRecognitionCtor,
  speechRecognitionHasStarted,
  speechRecognitionInFlight,
  voiceSearchSupported,
  waitForSpeechRecognitionIdle,
  type SpeechRecognitionCtor,
  type SpeechRecognitionLike,
  type SpeechRecognitionResultEventLike,
} from "@/domain/speech-recognition";

afterEach(() => {
  resetSpeechRecognitionActivity();
});

describe("mapSpeechError", () => {
  test("classifies browser error codes", () => {
    expect(mapSpeechError("not-allowed")).toBe("denied");
    expect(mapSpeechError("service-not-allowed")).toBe("denied");
    expect(mapSpeechError("no-speech")).toBe("no-speech");
    expect(mapSpeechError("network")).toBe("network");
    expect(mapSpeechError("aborted")).toBe("aborted");
    expect(mapSpeechError("audio-capture")).toBe("capture");
    expect(mapSpeechError("unknown")).toBe("other");
  });
});

describe("speechErrorUserMessage", () => {
  test("returns copy for aborted and other failures", () => {
    expect(speechErrorUserMessage("aborted")).toMatch(/keyboard microphone/i);
    expect(speechErrorUserMessage("denied")).toMatch(/type instead/i);
    expect(speechErrorUserMessage("capture")).toMatch(/microphone is unavailable/i);
  });
});

describe("readTranscript", () => {
  test("joins final and interim pieces", () => {
    const results = {
      length: 2,
      0: { isFinal: true, length: 1, 0: { transcript: "chicken " } },
      1: { isFinal: false, length: 1, 0: { transcript: "soup" } },
    };
    expect(readTranscript(results)).toEqual({ text: "chicken soup", hasFinal: true });
  });
});

describe("speechRecognitionCtor", () => {
  test("prefers SpeechRecognition over webkit", () => {
    const standard = function Standard() {} as unknown as SpeechRecognitionCtor;
    const webkit = function Webkit() {} as unknown as SpeechRecognitionCtor;
    const win = { SpeechRecognition: standard, webkitSpeechRecognition: webkit } as unknown as Window;
    expect(speechRecognitionCtor(win)).toBe(standard);
  });

  test("falls back to webkitSpeechRecognition", () => {
    const webkit = function Webkit() {} as unknown as SpeechRecognitionCtor;
    const win = { webkitSpeechRecognition: webkit } as unknown as Window;
    expect(speechRecognitionCtor(win)).toBe(webkit);
  });

  test("voiceSearchSupported is false without a ctor", () => {
    expect(voiceSearchSupported({} as Window)).toBe(false);
  });
});

describe("createVoiceSearchSession", () => {
  test("wires recognition and delivers transcripts", () => {
    const recognitionRef: { current: SpeechRecognitionLike | null } = { current: null };
    const Ctor = vi.fn(function Mock(this: SpeechRecognitionLike) {
      recognitionRef.current = this;
      this.continuous = false;
      this.interimResults = false;
      this.lang = "";
      this.maxAlternatives = 1;
      this.onstart = null;
      this.onend = null;
      this.onerror = null;
      this.onresult = null;
      this.start = vi.fn();
      this.stop = vi.fn();
      this.abort = vi.fn();
    }) as unknown as SpeechRecognitionCtor;

    const onTranscript = vi.fn();
    const session = createVoiceSearchSession({ onTranscript, onStart: vi.fn() }, Ctor);
    expect(session).not.toBeNull();
    session?.start();
    expect(Ctor).toHaveBeenCalledOnce();
    const recognition = recognitionRef.current;
    expect(recognition).not.toBeNull();
    expect(recognition!.continuous).toBe(false);
    expect(recognition!.interimResults).toBe(true);
    expect(recognition!.lang).toBe("en-US");

    const event: SpeechRecognitionResultEventLike = {
      resultIndex: 0,
      results: {
        length: 1,
        0: { isFinal: true, length: 1, 0: { transcript: "  oats  " } },
      },
    };
    recognition!.onresult?.(event);
    expect(onTranscript).toHaveBeenCalledWith("oats", "final");

    const onError = vi.fn();
    const errorSession = createVoiceSearchSession({ onTranscript, onError }, Ctor);
    expect(errorSession).not.toBeNull();
    const errorRecognition = recognitionRef.current;
    errorRecognition!.onerror?.({ error: "aborted" });
    expect(onError).toHaveBeenCalledWith("aborted");
    errorRecognition!.onerror?.({ error: "not-allowed" });
    expect(onError).toHaveBeenCalledWith("denied");
  });

  test("tracks an in-flight session until recognition ends", async () => {
    const recognitionRef: { current: SpeechRecognitionLike | null } = { current: null };
    const Ctor = vi.fn(function Mock(this: SpeechRecognitionLike) {
      recognitionRef.current = this;
      this.continuous = false;
      this.interimResults = false;
      this.lang = "";
      this.maxAlternatives = 1;
      this.onstart = null;
      this.onend = null;
      this.onerror = null;
      this.onresult = null;
      this.start = vi.fn();
      this.stop = vi.fn();
      this.abort = vi.fn();
    }) as unknown as SpeechRecognitionCtor;

    const session = createVoiceSearchSession({ onTranscript: vi.fn() }, Ctor);
    session?.start();
    expect(speechRecognitionInFlight()).toBe(true);
    expect(speechRecognitionHasStarted()).toBe(true);
    recognitionRef.current!.onend?.();
    expect(speechRecognitionInFlight()).toBe(false);
    await waitForSpeechRecognitionIdle(10);
  });
});

describe("apple speech priming", () => {
  test("detects iPhone browsers", () => {
    expect(
      isAppleTouchBrowser({
        navigator: { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 27_0 like Mac OS X)", platform: "iPhone", maxTouchPoints: 5 },
      } as unknown as Window),
    ).toBe(true);
    expect(
      isAppleTouchBrowser({
        navigator: { userAgent: "Mozilla/5.0", platform: "Linux x86_64", maxTouchPoints: 0 },
      } as unknown as Window),
    ).toBe(false);
  });

  test("wakes a later Apple listen with a short spoken phrase", async () => {
    const recognitionRef: { current: SpeechRecognitionLike | null } = { current: null };
    const Ctor = vi.fn(function Mock(this: SpeechRecognitionLike) {
      recognitionRef.current = this;
      this.continuous = false;
      this.interimResults = false;
      this.lang = "";
      this.maxAlternatives = 1;
      this.onstart = null;
      this.onend = null;
      this.onerror = null;
      this.onresult = null;
      this.start = vi.fn();
      this.stop = vi.fn();
      this.abort = vi.fn();
    }) as unknown as SpeechRecognitionCtor;
    createVoiceSearchSession({ onTranscript: vi.fn() }, Ctor)?.start();

    const spoken: { text: string; volume: number }[] = [];
    const win = {
      navigator: { userAgent: "iPhone", platform: "iPhone", maxTouchPoints: 5 },
      SpeechSynthesisUtterance: class {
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
      speechSynthesis: {
        cancel() {},
        speak(utterance: { text: string; volume: number; onend: (() => void) | null }) {
          spoken.push({ text: utterance.text, volume: utterance.volume });
          utterance.onend?.();
        },
      },
    } as unknown as Window;

    await primeAppleSpeechCapture(win);
    expect(spoken).toEqual([{ text: "OK", volume: 1 }]);
  });
});
