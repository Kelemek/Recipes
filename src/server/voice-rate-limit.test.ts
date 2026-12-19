import { describe, expect, test } from "vitest";
import { allowVoiceTranscribe } from "@/server/voice-rate-limit";

describe("allowVoiceTranscribe", () => {
  test("allows twelve transcripts in a minute and then waits for the window to move", () => {
    const user = "voice-window-user";
    const start = 2_000_000;
    for (let i = 0; i < 12; i += 1) {
      expect(allowVoiceTranscribe(user, start + i)).toBe(true);
    }
    expect(allowVoiceTranscribe(user, start + 12)).toBe(false);
    expect(allowVoiceTranscribe(user, start + 60_000)).toBe(true);
    expect(allowVoiceTranscribe("other-voice-user", start + 12)).toBe(true);
  });
});
