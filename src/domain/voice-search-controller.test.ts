/**
 * @vitest-environment jsdom
 */
import { afterEach, describe, expect, test } from "vitest";
import { resetSpeechRecognitionActivity } from "@/domain/speech-recognition";
import {
  bindVoiceSearchClient,
  getVoiceSearchView,
  resetVoiceSearchController,
  startVoiceSearch,
} from "@/domain/voice-search-controller";

class FakeRecognition {
  continuous = false;
  interimResults = false;
  lang = "";
  maxAlternatives = 1;
  onstart: (() => void) | null = null;
  onend: (() => void) | null = null;
  onerror: ((event: { error: string }) => void) | null = null;
  onresult: (() => void) | null = null;

  start() {
    this.onstart?.();
  }

  stop() {
    this.onend?.();
  }

  abort() {
    this.onend?.();
  }
}

afterEach(() => {
  resetVoiceSearchController();
  resetSpeechRecognitionActivity();
});

describe("voice search controller", () => {
  test("stops the previous field when another field starts listening", () => {
    Object.defineProperty(window, "SpeechRecognition", { configurable: true, value: FakeRecognition });
    const first = Symbol("first");
    const second = Symbol("second");
    bindVoiceSearchClient(first, {
      getValue: () => "",
      onChange: () => undefined,
      getOptions: () => ({ disabled: false, transcriptMode: "replace", commitInterim: true }),
    });
    bindVoiceSearchClient(second, {
      getValue: () => "",
      onChange: () => undefined,
      getOptions: () => ({ disabled: false, transcriptMode: "replace", commitInterim: true }),
    });

    startVoiceSearch(first);
    expect(getVoiceSearchView(first).listening).toBe(true);
    startVoiceSearch(second);
    expect(getVoiceSearchView(first).listening).toBe(false);
    expect(getVoiceSearchView(second).listening).toBe(true);
  });
});
