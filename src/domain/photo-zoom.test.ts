import { describe, expect, test } from "vitest";
import {
  DOUBLE_TAP_SCALE,
  MAX_SCALE,
  clampPan,
  clampScale,
  fittedSize,
  panBy,
  pinchDistance,
  zoomAt,
} from "@/domain/photo-zoom";

const stage = { width: 400, height: 800 };
const tallCard = { width: 300, height: 900 };

describe("photo zoom", () => {
  test("fits a tall card inside the stage", () => {
    const fitted = fittedSize(tallCard, stage);
    expect(fitted.height).toBe(800);
    expect(fitted.width).toBeCloseTo(800 / 3);
  });

  test("keeps scale between the fitted size and the zoom limit", () => {
    expect(clampScale(0.2)).toBe(1);
    expect(clampScale(20)).toBe(MAX_SCALE);
  });

  test("zooms toward the pinch point and then keeps the card on screen", () => {
    const fitted = fittedSize(tallCard, stage);
    const zoomed = zoomAt({ scale: 1, x: 0, y: 0 }, DOUBLE_TAP_SCALE, { x: 40, y: -80 }, fitted, stage);
    expect(zoomed.scale).toBe(DOUBLE_TAP_SCALE);
    expect(zoomed.x).toBeLessThan(0);
    expect(zoomed.y).toBeGreaterThan(0);
    const panned = panBy(zoomed, 1000, -1000, fitted, stage);
    const maxX = (fitted.width * DOUBLE_TAP_SCALE - stage.width) / 2;
    const maxY = (fitted.height * DOUBLE_TAP_SCALE - stage.height) / 2;
    expect(panned.x).toBe(maxX);
    expect(panned.y).toBe(-maxY);
  });

  test("does not pan a card that already fits", () => {
    const fitted = fittedSize(tallCard, stage);
    expect(clampPan({ scale: 1, x: 40, y: -20 }, fitted, stage)).toEqual({ scale: 1, x: 0, y: 0 });
  });

  test("measures the distance between two fingers", () => {
    expect(pinchDistance({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(5);
  });
});
