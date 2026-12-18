import { afterEach, describe, expect, test, vi } from "vitest";
import {
  KITCHEN_READ_ERROR,
  KITCHEN_WRITE_ERROR,
  kitchenReadFailure,
  kitchenWriteFailure,
  logKitchenError,
} from "@/server/kitchen-error";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("kitchen errors", () => {
  test("logs the real failure and throws the kitchen copy", () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    logKitchenError("recipes", new Error("boom"));
    logKitchenError("recipes", "plain");
    expect(logged).toHaveBeenCalledWith("recipes", "boom");
    expect(logged).toHaveBeenCalledWith("recipes", "plain");
    expect(() => kitchenReadFailure("recipes", { message: "db down" })).toThrow(KITCHEN_READ_ERROR);
    expect(() => kitchenReadFailure("recipes", null)).toThrow(KITCHEN_READ_ERROR);
    expect(() => kitchenWriteFailure("save", { message: "denied" })).toThrow(KITCHEN_WRITE_ERROR);
    expect(logged).toHaveBeenCalledWith("recipes", "db down");
    expect(logged).toHaveBeenCalledWith("recipes", "unknown read error");
    expect(logged).toHaveBeenCalledWith("save", "denied");
  });
});
