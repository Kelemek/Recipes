import { beforeEach, describe, expect, test, vi } from "vitest";
import { currentRequester, currentUserId, hasSession } from "@/server/session";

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
  client.getClaims.mockReset();
  client.rpc.mockReset();
});

describe("session", () => {
  test("returns the kitchen member and hides a signed-out or uninvited caller", async () => {
    client.getClaims.mockResolvedValue({
      data: { claims: { sub: "user-1", email: " cook@example.com " } },
      error: null,
    });
    client.rpc.mockResolvedValue({ data: true, error: null });
    expect(await currentRequester()).toEqual({ id: "user-1", label: "cook@example.com" });
    expect(await currentUserId()).toBe("user-1");
    expect(await hasSession()).toBe(true);

    client.getClaims.mockResolvedValue({ data: null, error: { message: "nope" } });
    expect(await currentRequester()).toBeNull();
    expect(await hasSession()).toBe(false);

    client.getClaims.mockResolvedValue({ data: { claims: { sub: "" } }, error: null });
    expect(await currentRequester()).toBeNull();

    client.getClaims.mockResolvedValue({ data: { claims: ["nope"] }, error: null });
    expect(await currentRequester()).toBeNull();

    client.getClaims.mockResolvedValue({ data: { claims: { sub: "user-1", email: "  " } }, error: null });
    client.rpc.mockResolvedValue({ data: false, error: null });
    expect(await currentRequester()).toBeNull();

    client.rpc.mockResolvedValue({ data: true, error: { message: "rpc" } });
    expect(await currentRequester()).toBeNull();

    client.rpc.mockResolvedValue({ data: true, error: null });
    expect(await currentRequester()).toEqual({ id: "user-1", label: null });
  });
});
