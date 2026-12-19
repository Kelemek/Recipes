/**
 * @vitest-environment jsdom
 */
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { VoiceSearchField } from "@/components/voice-search-field";
import { resetSpeechRecognitionActivity } from "@/domain/speech-recognition";
import { resetVoiceSearchController } from "@/domain/voice-search-controller";

type ResultEvent = {
  resultIndex: number;
  results: { length: number; 0: { isFinal: boolean; length: number; 0: { transcript: string } } };
};

class HeldEndRecognition {
  static instances: HeldEndRecognition[] = [];
  continuous = false;
  interimResults = false;
  lang = "";
  maxAlternatives = 1;
  onstart: (() => void) | null = null;
  onend: (() => void) | null = null;
  onerror: ((event: { error: string }) => void) | null = null;
  onresult: ((event: ResultEvent) => void) | null = null;

  constructor() {
    HeldEndRecognition.instances.push(this);
  }

  start() {
    this.onstart?.();
  }

  stop() {}

  abort() {
    this.onerror?.({ error: "aborted" });
  }

  finish() {
    this.onend?.();
  }

  hear(transcript: string) {
    this.onresult?.({
      resultIndex: 0,
      results: { length: 1, 0: { isFinal: true, length: 1, 0: { transcript } } },
    });
  }
}

function SearchBox() {
  const [value, setValue] = useState("");
  return <VoiceSearchField id="recipes-q" type="search" value={value} onChange={setValue} />;
}

beforeEach(() => {
  HeldEndRecognition.instances = [];
  Object.defineProperty(window, "SpeechRecognition", { configurable: true, value: HeldEndRecognition });
  resetVoiceSearchController();
  resetSpeechRecognitionActivity();
});

afterEach(() => {
  cleanup();
  resetVoiceSearchController();
  resetSpeechRecognitionActivity();
});

describe("VoiceSearchField mic button", () => {
  test("starts a second listen after the first session ends late", async () => {
    const user = userEvent.setup();
    render(<SearchBox />);

    await user.click(screen.getByRole("button", { name: "Search by voice" }));
    expect(screen.getByRole("button", { name: "Stop listening" })).toHaveProperty("ariaPressed", "true");
    act(() => {
      HeldEndRecognition.instances[0]?.hear("soup");
    });
    expect(screen.getByRole("searchbox")).toHaveProperty("value", "soup");

    await user.click(screen.getByRole("button", { name: "Stop listening" }));
    await user.click(screen.getByRole("button", { name: "Search by voice" }));
    act(() => {
      HeldEndRecognition.instances[0]?.finish();
    });

    expect(screen.getByRole("button", { name: "Stop listening" })).toHaveProperty("ariaPressed", "true");
    act(() => {
      HeldEndRecognition.instances.at(-1)?.hear("stew");
    });
    expect(screen.getByRole("searchbox")).toHaveProperty("value", "stew");
  });
});
