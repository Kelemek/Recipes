const WINDOW_MS = 60_000;
const MAX_LOOKUPS = 20;
const hits = new Map<string, number[]>();

export function allowOpenFoodFactsLookup(userId: string, now = Date.now()): boolean {
  const windowStart = now - WINDOW_MS;
  const recent = (hits.get(userId) ?? []).filter((stamp) => stamp > windowStart);
  if (recent.length >= MAX_LOOKUPS) {
    hits.set(userId, recent);
    return false;
  }
  recent.push(now);
  hits.set(userId, recent);
  return true;
}
