export const MIN_SERVINGS = 1;
export const MIN_MULTIPLIER = 0.25;
export const MULTIPLIER_STEP = 0.25;
export const SCALE_PRESETS = [0.5, 1, 2] as const;

const UNICODE_FRACTIONS: Record<string, number> = {
  "½": 1 / 2,
  "⅓": 1 / 3,
  "⅔": 2 / 3,
  "¼": 1 / 4,
  "¾": 3 / 4,
  "⅕": 1 / 5,
  "⅖": 2 / 5,
  "⅗": 3 / 5,
  "⅘": 4 / 5,
  "⅙": 1 / 6,
  "⅚": 5 / 6,
  "⅛": 1 / 8,
  "⅜": 3 / 8,
  "⅝": 5 / 8,
  "⅞": 7 / 8,
};

const UNICODE_FRACTION_CLASS = "½⅓⅔¼¾⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞";

export type ScaleMode = "servings" | "multiplier";

export type AppliedScale =
  | { mode: "servings"; servings: number }
  | { mode: "multiplier"; factor: number };

export type ScaledIngredient = {
  text: string;
  quantity: string | null;
  rest: string;
  scaled: boolean;
};

type QuantityMatch = {
  value: number;
  end: number;
};

type LeadingQuantity =
  | { kind: "single"; value: number; end: number }
  | { kind: "range"; low: number; high: number; separator: string; end: number };

export function scaleModeForServings(servings: number | null): ScaleMode {
  return servings !== null && servings >= 2 ? "servings" : "multiplier";
}

export function defaultAppliedScale(originalServings: number | null): AppliedScale {
  if (scaleModeForServings(originalServings) === "servings" && originalServings !== null) {
    return { mode: "servings", servings: originalServings };
  }
  return { mode: "multiplier", factor: 1 };
}

export function scaleFactor(originalServings: number | null, applied: AppliedScale): number {
  switch (applied.mode) {
    case "servings": {
      if (originalServings === null || originalServings <= 0) return 1;
      return applied.servings / originalServings;
    }
    case "multiplier":
      return applied.factor;
    default: {
      const unreachable: never = applied;
      return unreachable;
    }
  }
}

export function isUnscaled(originalServings: number | null, applied: AppliedScale): boolean {
  return scaleFactor(originalServings, applied) === 1;
}

export function clampServings(value: number): number {
  if (!Number.isFinite(value)) return MIN_SERVINGS;
  return Math.max(MIN_SERVINGS, Math.round(value));
}

export function clampMultiplier(value: number): number {
  if (!Number.isFinite(value)) return 1;
  const stepped = Math.round(value / MULTIPLIER_STEP) * MULTIPLIER_STEP;
  return Math.max(MIN_MULTIPLIER, Number(stepped.toFixed(2)));
}

export function parseServingsParam(value: string | null): number | null {
  if (value === null || value.trim() === "") return null;
  if (!/^\d+$/.test(value.trim())) return null;
  const parsed = Number(value.trim());
  if (!Number.isInteger(parsed) || parsed < MIN_SERVINGS) return null;
  return parsed;
}

export function parseScaleParam(value: string | null): number | null {
  if (value === null || value.trim() === "") return null;
  const parsed = Number(value.trim());
  if (!Number.isFinite(parsed) || parsed < MIN_MULTIPLIER) return null;
  return parsed;
}

export function recipeSearchFromParams(
  params: Record<string, string | string[] | undefined> | undefined,
): string {
  if (!params) return "";
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (typeof value === "string" && value !== "") search.set(key, value);
    else if (Array.isArray(value) && typeof value[0] === "string" && value[0] !== "") {
      search.set(key, value[0]);
    }
  }
  const query = search.toString();
  return query === "" ? "" : `?${query}`;
}

export function appliedScaleFromSearch(
  originalServings: number | null,
  search: string,
): AppliedScale {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  if (scaleModeForServings(originalServings) === "servings") {
    const servings = parseServingsParam(params.get("servings"));
    if (servings !== null) return { mode: "servings", servings };
    return defaultAppliedScale(originalServings);
  }
  const factor = parseScaleParam(params.get("scale"));
  if (factor !== null) return { mode: "multiplier", factor };
  return defaultAppliedScale(originalServings);
}

export function recipeScaleHref(
  pathname: string,
  search: string,
  originalServings: number | null,
  applied: AppliedScale,
): string {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  params.delete("servings");
  params.delete("scale");
  if (!isUnscaled(originalServings, applied)) {
    switch (applied.mode) {
      case "servings":
        params.set("servings", String(applied.servings));
        break;
      case "multiplier":
        params.set("scale", formatMultiplier(applied.factor));
        break;
      default: {
        const unreachable: never = applied;
        return unreachable;
      }
    }
  }
  const query = params.toString();
  return query === "" ? pathname : `${pathname}?${query}`;
}

export function formatMultiplier(factor: number): string {
  return String(Number(factor.toFixed(2)));
}

export function scalePillLabel(originalServings: number | null, applied: AppliedScale): string {
  switch (applied.mode) {
    case "servings":
      return `Serving ${applied.servings}`;
    case "multiplier":
      return isUnscaled(originalServings, applied)
        ? "Scale 1x"
        : `${formatMultiplier(applied.factor)}x`;
    default: {
      const unreachable: never = applied;
      return unreachable;
    }
  }
}

export function scaleBannerText(originalServings: number | null, applied: AppliedScale): string | null {
  if (isUnscaled(originalServings, applied)) return null;
  switch (applied.mode) {
    case "servings":
      return `scaled from ${originalServings} → ${applied.servings}`;
    case "multiplier":
      return `scaled to ${formatMultiplier(applied.factor)}x`;
    default: {
      const unreachable: never = applied;
      return unreachable;
    }
  }
}

export function presetServings(originalServings: number, preset: number): number {
  return clampServings(originalServings * preset);
}

export function scaleIngredientLine(line: string, factor: number): ScaledIngredient {
  const unchanged: ScaledIngredient = { text: line, quantity: null, rest: line, scaled: false };
  if (!Number.isFinite(factor) || factor === 1) return unchanged;
  if (line.trimEnd().endsWith(":")) return unchanged;
  const leading = parseLeadingQuantity(line);
  if (!leading) return unchanged;
  const quantity = formatLeading(leading, factor);
  const rest = line.slice(leading.end);
  return {
    text: `${quantity}${rest}`,
    quantity,
    rest,
    scaled: true,
  };
}

export function scaleIngredientLines(lines: readonly string[], factor: number): ScaledIngredient[] {
  return lines.map((line) => scaleIngredientLine(line, factor));
}

function formatLeading(leading: LeadingQuantity, factor: number): string {
  switch (leading.kind) {
    case "single":
      return formatCulinary(roundCulinary(leading.value * factor));
    case "range":
      return `${formatCulinary(roundCulinary(leading.low * factor))}${leading.separator}${formatCulinary(roundCulinary(leading.high * factor))}`;
    default: {
      const unreachable: never = leading;
      return unreachable;
    }
  }
}

export function roundCulinary(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.round(value * 8) / 8;
}

export function formatCulinary(value: number): string {
  const eighths = Math.round(value * 8);
  if (eighths <= 0) return "0";
  const whole = Math.floor(eighths / 8);
  const remainder = eighths % 8;
  if (remainder === 0) return String(whole);
  const fraction = reducedFraction(remainder, 8);
  if (whole === 0) return fraction;
  return `${whole} ${fraction}`;
}

function reducedFraction(numerator: number, denominator: number): string {
  const divisor = gcd(numerator, denominator);
  return `${numerator / divisor}/${denominator / divisor}`;
}

function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const next = x % y;
    x = y;
    y = next;
  }
  return x === 0 ? 1 : x;
}

function parseLeadingQuantity(line: string): LeadingQuantity | null {
  const first = parseQuantityAt(line, 0);
  if (!first) return null;
  const range = parseRangeAfter(line, first);
  if (range) return range;
  if (!quantityEndsCleanly(line, first.end)) return null;
  return { kind: "single", value: first.value, end: first.end };
}

function parseRangeAfter(line: string, first: QuantityMatch): LeadingQuantity | null {
  const index = first.end;
  const spaced = skipSpaces(line, index);
  const separator = readRangeSeparator(line, index, spaced);
  if (!separator) return null;
  const second = parseQuantityAt(line, separator.next);
  if (!second) return null;
  if (!quantityEndsCleanly(line, second.end)) return null;
  return {
    kind: "range",
    low: first.value,
    high: second.value,
    separator: line.slice(first.end, separator.next),
    end: second.end,
  };
}

function readRangeSeparator(
  line: string,
  afterFirst: number,
  spaced: number,
): { next: number } | null {
  const dash = line[spaced];
  if (dash === "-" || dash === "–" || dash === "—") {
    return { next: skipSpaces(line, spaced + 1) };
  }
  if (spaced === afterFirst) return null;
  if (line.slice(spaced, spaced + 2).toLowerCase() !== "to") return null;
  const afterTo = spaced + 2;
  if (afterTo < line.length && !isSpace(line[afterTo])) return null;
  return { next: skipSpaces(line, afterTo) };
}

function parseQuantityAt(line: string, start: number): QuantityMatch | null {
  const mixed = parseMixedAt(line, start);
  if (mixed) return mixed;
  const fraction = parseFractionAt(line, start);
  if (fraction) return fraction;
  const unicode = parseUnicodeAt(line, start);
  if (unicode) return unicode;
  return parseNumberAt(line, start);
}

function parseMixedAt(line: string, start: number): QuantityMatch | null {
  const whole = parseWholeAt(line, start);
  if (!whole) return null;
  const attached = parseUnicodeAt(line, whole.end);
  if (attached) return { value: whole.value + attached.value, end: attached.end };
  const spaced = skipSpaces(line, whole.end);
  if (spaced > whole.end) {
    const fraction = parseFractionAt(line, spaced) ?? parseUnicodeAt(line, spaced);
    if (fraction) return { value: whole.value + fraction.value, end: fraction.end };
  }
  if (line[whole.end] === "-") {
    const fraction = parseFractionAt(line, whole.end + 1);
    if (fraction && fraction.value < 1) {
      return { value: whole.value + fraction.value, end: fraction.end };
    }
  }
  return null;
}

function parseFractionAt(line: string, start: number): QuantityMatch | null {
  const numerator = parseWholeAt(line, start);
  if (!numerator) return null;
  if (line[numerator.end] !== "/") return null;
  const denominator = parseWholeAt(line, numerator.end + 1);
  if (!denominator || denominator.value === 0) return null;
  return { value: numerator.value / denominator.value, end: denominator.end };
}

function parseUnicodeAt(line: string, start: number): QuantityMatch | null {
  const glyph = line[start];
  if (!glyph) return null;
  const value = UNICODE_FRACTIONS[glyph];
  if (value === undefined) return null;
  return { value, end: start + 1 };
}

function parseNumberAt(line: string, start: number): QuantityMatch | null {
  const match = /^(?:\d+\.\d+|\.\d+|\d+)/.exec(line.slice(start));
  if (!match) return null;
  return { value: Number(match[0]), end: start + match[0].length };
}

function parseWholeAt(line: string, start: number): QuantityMatch | null {
  const match = /^\d+/.exec(line.slice(start));
  if (!match) return null;
  return { value: Number(match[0]), end: start + match[0].length };
}

function quantityEndsCleanly(line: string, end: number): boolean {
  if (end >= line.length) return true;
  const next = line[end];
  if (next === undefined) return true;
  if (isSpace(next) || next === "(" || next === "," || next === "*") return true;
  if (next === "/" || next === "." || (next >= "0" && next <= "9")) return false;
  if (UNICODE_FRACTION_CLASS.includes(next)) return false;
  return true;
}

function skipSpaces(line: string, start: number): number {
  let index = start;
  while (index < line.length && isSpace(line[index])) index += 1;
  return index;
}

function isSpace(value: string | undefined): boolean {
  return value === " " || value === "\t";
}
