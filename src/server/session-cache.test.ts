import { beforeEach, describe, expect, test, vi } from "vitest";

const cacheState = vi.hoisted(() => {
  const maps: Map<string, unknown>[] = [];
  return {
    reset() {
      for (const map of maps) map.clear();
    },
    cache<T extends (...args: never[]) => unknown>(fn: T): T {
      const map = new Map<string, unknown>();
      maps.push(map);
      return ((...args: never[]) => {
        const key = JSON.stringify(args);
        if (map.has(key)) return map.get(key);
        const value = fn(...args);
        map.set(key, value);
        return value;
      }) as T;
    },
  };
});

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return { ...actual, cache: cacheState.cache };
});

const client = vi.hoisted(() => ({
  getClaims: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock("@/server/supabase", () => ({
  createClient: async () => ({
    auth: { getClaims: client.getClaims },
    rpc: client.rpc,
  }),
}));

beforeEach(() => {
  cacheState.reset();
  client.getClaims.mockReset();
  client.rpc.mockReset();
  client.getClaims.mockResolvedValue({
    data: { claims: { sub: "user-1" } },
    error: null,
  });
  client.rpc.mockResolvedValue({ data: true, error: null });
});

describe("session request cache", () => {
  test("shares one auth lookup and membership check across callers", async () => {
    const { currentRequester, currentUserId, hasSession } = await import("@/server/session");
    expect(await currentRequester()).toEqual({ id: "user-1", label: null });
    expect(await currentUserId()).toBe("user-1");
    expect(await hasSession()).toBe(true);
    expect(await currentRequester()).toEqual({ id: "user-1", label: null });
    expect(client.getClaims).toHaveBeenCalledTimes(1);
    expect(client.rpc).toHaveBeenCalledTimes(1);
    expect(client.rpc).toHaveBeenCalledWith("is_kitchen_member");
  });
});
