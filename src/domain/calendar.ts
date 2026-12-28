export type PlanView = "week" | "month";

export const WEEK_START_CHOICES = [
  { value: "monday", label: "Monday" },
  { value: "sunday", label: "Sunday" },
] as const;

export type WeekStartsOn = (typeof WEEK_START_CHOICES)[number]["value"];

export type WeekStartsAck =
  | { ok: true; weekStartsOn: WeekStartsOn }
  | { ok: false; reason: "missing" | "invalid" };

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function parseWeekStartsOn(value: unknown): WeekStartsOn {
  return value === "sunday" ? "sunday" : "monday";
}

export function isWeekStartsOn(value: string): value is WeekStartsOn {
  return value === "monday" || value === "sunday";
}

export function parseWeekStartsAck(value: unknown): WeekStartsAck | null {
  const record = rpcRecord(value);
  if (!record) return null;
  if (record.ok === true && (record.week_starts_on === "monday" || record.week_starts_on === "sunday")) {
    return { ok: true, weekStartsOn: record.week_starts_on };
  }
  if (record.ok === false && (record.reason === "missing" || record.reason === "invalid")) {
    return { ok: false, reason: record.reason };
  }
  return null;
}

function rpcRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value === "string") {
    try {
      return rpcRecord(JSON.parse(value));
    } catch {
      return null;
    }
  }
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

type DateParts = { year: number; month: number; day: number };

function parts(iso: string): DateParts | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return null;
  }
  return { year, month, day };
}

function formatUtc(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function isIsoDate(value: string): boolean {
  return parts(value) !== null;
}

export function weekDates(anchor: string, weekStartsOn: WeekStartsOn = "monday"): string[] {
  const parsed = parts(anchor);
  if (!parsed) return [];
  const date = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day));
  date.setUTCDate(date.getUTCDate() + weekStartOffset(date.getUTCDay(), weekStartsOn));
  const days: string[] = [];
  for (let index = 0; index < 7; index += 1) {
    days.push(formatUtc(date));
    date.setUTCDate(date.getUTCDate() + 1);
  }
  return days;
}

function weekStartOffset(weekday: number, weekStartsOn: WeekStartsOn): number {
  switch (weekStartsOn) {
    case "sunday":
      return -weekday;
    case "monday":
      return weekday === 0 ? -6 : 1 - weekday;
    default: {
      const unreachable: never = weekStartsOn;
      return unreachable;
    }
  }
}

export function shiftIsoDate(iso: string, days: number): string {
  const parsed = parts(iso);
  if (!parsed) return iso;
  const date = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day));
  date.setUTCDate(date.getUTCDate() + days);
  return formatUtc(date);
}

export function shiftMonth(iso: string, months: number): string {
  const parsed = parts(iso);
  if (!parsed) return iso;
  const date = new Date(Date.UTC(parsed.year, parsed.month - 1 + months, 1));
  const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(parsed.day, last));
  return formatUtc(date);
}

export function monthGrid(anchor: string, weekStartsOn: WeekStartsOn = "monday"): string[][] {
  const parsed = parts(anchor);
  if (!parsed) return [];
  const firstOfMonth = formatUtc(new Date(Date.UTC(parsed.year, parsed.month - 1, 1)));
  const lastDay = new Date(Date.UTC(parsed.year, parsed.month, 0)).getUTCDate();
  const lastIso = formatUtc(new Date(Date.UTC(parsed.year, parsed.month - 1, lastDay)));
  const weeks: string[][] = [];
  let start = weekDates(firstOfMonth, weekStartsOn)[0];
  while (start && start <= lastIso) {
    const week = weekDates(start, weekStartsOn);
    if (week.length === 0) break;
    weeks.push(week);
    start = shiftIsoDate(start, 7);
  }
  return weeks;
}

export function planView(value: string | undefined): PlanView {
  return value === "month" ? "month" : "week";
}

export function shiftAnchor(anchor: string, view: PlanView, direction: -1 | 1): string {
  switch (view) {
    case "week":
      return shiftIsoDate(anchor, direction * 7);
    case "month":
      return shiftMonth(anchor, direction);
    default: {
      const unreachable: never = view;
      return unreachable;
    }
  }
}

export function localIsoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function utcIsoDate(date: Date): string {
  return formatUtc(date);
}

export function utcIsoDateMinusOne(date: Date): string {
  const shifted = new Date(date.getTime());
  shifted.setUTCDate(shifted.getUTCDate() - 1);
  return formatUtc(shifted);
}

export function weekdayName(iso: string): string {
  const parsed = parts(iso);
  if (!parsed) return "";
  const date = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day));
  return WEEKDAYS[date.getUTCDay()] ?? "";
}

export function longDate(iso: string): string {
  const parsed = parts(iso);
  if (!parsed) return iso;
  const month = MONTHS[parsed.month - 1] ?? "";
  return `${weekdayName(iso)}, ${month} ${parsed.day}`;
}

export function rangeLabel(anchor: string, view: PlanView, weekStartsOn: WeekStartsOn = "monday"): string {
  switch (view) {
    case "month": {
      const parsed = parts(anchor);
      if (!parsed) return anchor;
      const month = MONTHS[parsed.month - 1] ?? "";
      return `${month} ${parsed.year}`;
    }
    case "week": {
      const week = weekDates(anchor, weekStartsOn);
      const first = week[0];
      const last = week[6];
      if (!first || !last) return anchor;
      return `${mediumDate(first)} to ${mediumDate(last)}`;
    }
    default: {
      const unreachable: never = view;
      return unreachable;
    }
  }
}

function mediumDate(iso: string): string {
  const parsed = parts(iso);
  if (!parsed) return iso;
  const month = MONTHS[parsed.month - 1] ?? "";
  return `${month} ${parsed.day}, ${parsed.year}`;
}
