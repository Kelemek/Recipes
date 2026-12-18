import { describe, expect, test } from "vitest";
import { allowOpenFoodFactsLookup } from "@/server/off-rate-limit";

describe("allowOpenFoodFactsLookup", () => {
  test("allows twenty lookups in a minute and then waits for the window to move", () => {
    const user = "window-user";
    const start = 1_000_000;
    for (let i = 0; i < 20; i += 1) {
      expect(allowOpenFoodFactsLookup(user, start + i)).toBe(true);
    }
    expect(allowOpenFoodFactsLookup(user, start + 20)).toBe(false);
    expect(allowOpenFoodFactsLookup(user, start + 60_000)).toBe(true);
    expect(allowOpenFoodFactsLookup("other-user", start + 20)).toBe(true);
  });
});
