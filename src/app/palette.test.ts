import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";

const css = readFileSync(path.join(import.meta.dirname, "globals.css"), "utf8");
const [lightBlock, nightBlock] = css.split('html[data-theme="night"]');

function token(block: string, name: string): string {
  const match = block.match(new RegExp(`--${name}:\\s*([^;]+);`));
  if (!match) throw new Error(`missing --${name}`);
  return match[1].trim();
}

function channel(hex: string): [number, number, number] {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function luminance(hex: string): number {
  const linear = channel(hex).map((part) => {
    const value = part / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function contrast(foreground: string, background: string): number {
  const lighter = Math.max(luminance(foreground), luminance(background));
  const darker = Math.min(luminance(foreground), luminance(background));
  return (lighter + 0.05) / (darker + 0.05);
}

function mix(foreground: string, background: string, alpha: number): string {
  const mixed = channel(foreground).map((part, index) =>
    Math.round(part * alpha + channel(background)[index] * (1 - alpha)),
  );
  return `#${mixed.map((part) => part.toString(16).padStart(2, "0")).join("")}`;
}

describe("theme palette", () => {
  test("keeps the light cookbook colors and the night espresso colors", () => {
    expect(token(lightBlock, "paper")).toBe("#f6f1e7");
    expect(token(lightBlock, "ink")).toBe("#2c2416");
    expect(token(lightBlock, "tomato")).toBe("#9c3b2e");
    expect(token(lightBlock, "green")).toBe("#2f5d50");
    expect(token(lightBlock, "card")).toBe("#ffffff");
    expect(token(lightBlock, "field")).toBe("#fffaf3");
    expect(token(lightBlock, "on-accent")).toBe("#f6f1e7");

    expect(token(nightBlock, "paper")).toBe("#1e1a15");
    expect(token(nightBlock, "ink")).toBe("#efe6d6");
    expect(token(nightBlock, "tomato")).toBe("#e58a76");
    expect(token(nightBlock, "green")).toBe("#8fc2ad");
    expect(token(nightBlock, "card")).toBe("#2a241c");
    expect(token(nightBlock, "field")).toBe("#2a241c");
    expect(token(nightBlock, "on-accent")).toBe("#1e1a15");
  });

  test("keeps text on paper, fields, and accent buttons above AA", () => {
    for (const block of [lightBlock, nightBlock]) {
      const paper = token(block, "paper");
      const field = token(block, "field");
      const ink = token(block, "ink");
      const accent = token(block, "on-accent");
      expect(contrast(ink, paper)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(ink, field)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(token(block, "tomato"), paper)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(token(block, "green"), paper)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(accent, token(block, "tomato"))).toBeGreaterThanOrEqual(4.5);
      expect(contrast(accent, token(block, "green"))).toBeGreaterThanOrEqual(4.5);
      expect(contrast(mix(ink, field, 0.7), field)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(token(block, "muted"), paper)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(token(block, "muted"), field)).toBeGreaterThanOrEqual(4.5);
    }
  });
});
