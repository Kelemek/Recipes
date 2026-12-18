import { describe, expect, test, vi } from "vitest";
import { claimVoiceSearch, releaseVoiceSearch, resetVoiceSearchRegistry } from "@/domain/voice-search-registry";

describe("voice-search-registry", () => {
  test("stops the previous owner when a new one claims", () => {
    resetVoiceSearchRegistry();
    const first = Symbol("first");
    const second = Symbol("second");
    const stopFirst = vi.fn();
    const stopSecond = vi.fn();
    claimVoiceSearch(first, stopFirst);
    claimVoiceSearch(second, stopSecond);
    expect(stopFirst).toHaveBeenCalledOnce();
    expect(stopSecond).not.toHaveBeenCalled();
  });

  test("release only clears the matching owner", () => {
    resetVoiceSearchRegistry();
    const owner = Symbol("owner");
    const stop = vi.fn();
    claimVoiceSearch(owner, stop);
    releaseVoiceSearch(Symbol("other"));
    claimVoiceSearch(Symbol("next"), vi.fn());
    expect(stop).toHaveBeenCalledOnce();
    resetVoiceSearchRegistry();
  });
});