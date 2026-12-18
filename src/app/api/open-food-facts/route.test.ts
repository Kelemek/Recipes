import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { OPEN_FOOD_FACTS_USER_AGENT, openFoodFactsMessage } from "@/domain/open-food-facts";
import { GET } from "@/app/api/open-food-facts/route";

const session = vi.hoisted(() => ({
  hasSession: vi.fn(async () => true),
  currentUserId: vi.fn(async () => "user-1"),
}));

vi.mock("@/server/session", () => ({
  hasSession: session.hasSession,
  currentUserId: session.currentUserId,
}));

function call(barcode: string) {
  return GET(new Request(`http://localhost/api/open-food-facts?barcode=${encodeURIComponent(barcode)}`));
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("GET /api/open-food-facts", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    session.hasSession.mockReset();
    session.hasSession.mockResolvedValue(true);
    session.currentUserId.mockReset();
    session.currentUserId.mockResolvedValue(`user-${Math.random()}`);
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test("rejects a signed-out caller before it calls Open Food Facts", async () => {
    session.hasSession.mockResolvedValue(false);
    const response = await call("0012000161152");
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: openFoodFactsMessage.signIn });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("rejects a barcode that is not a product code without calling Open Food Facts", async () => {
    expect((await call("   ")).status).toBe(400);
    expect((await call("milk")).status).toBe(400);
    expect(await (await call("milk")).json()).toEqual({ error: openFoodFactsMessage.invalid });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("returns the grocery name and sends a descriptive user agent", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(200, {
        status: 1,
        product: { brands: "Cheerios", product_name: "Cheerios Honey Nut", quantity: "18 oz" },
      }),
    );

    const response = await call("0123-4567-8905");
    const body: unknown = await response.json();
    expect(response.status).toBe(200);
    expect(body).toEqual({ name: "Cheerios Honey Nut (18 oz)", barcode: "012345678905" });
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(JSON.stringify(body)).not.toContain("api_key");

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const parsed = new URL(url);
    expect(`${parsed.origin}${parsed.pathname}`).toBe(
      "https://world.openfoodfacts.org/api/v2/product/012345678905.json",
    );
    expect(parsed.searchParams.get("fields")).toBe(
      "product_name,product_name_en,generic_name,generic_name_en,brands,quantity",
    );
    expect(init.cache).toBe("no-store");
    expect(init.headers).toMatchObject({
      accept: "application/json",
      "user-agent": OPEN_FOOD_FACTS_USER_AGENT,
    });
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  test("returns a miss for an unknown product and a failure when the network drops", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { status: 0, status_verbose: "product not found" }));
    const missing = await call("0012000161152");
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({ error: openFoodFactsMessage.notFound });

    fetchMock.mockResolvedValueOnce(jsonResponse(429, { status: 0 }));
    const limited = await call("0012000161152");
    expect(limited.status).toBe(429);
    expect(await limited.json()).toEqual({ error: openFoodFactsMessage.rateLimit });

    fetchMock.mockRejectedValueOnce(new Error("down"));
    const failed = await call("0012000161152");
    expect(failed.status).toBe(502);
    expect(await failed.json()).toEqual({ error: openFoodFactsMessage.failed });
  });

  test("limits lookups for one signed-in kitchen member", async () => {
    session.currentUserId.mockResolvedValue("rate-user");
    fetchMock.mockImplementation(() =>
      Promise.resolve(jsonResponse(200, { status: 0, status_verbose: "product not found" })),
    );
    for (let i = 0; i < 20; i += 1) {
      expect((await call("0012000161152")).status).toBe(404);
    }
    const limited = await call("0012000161152");
    expect(limited.status).toBe(429);
    expect(await limited.json()).toEqual({ error: openFoodFactsMessage.rateLimit });
    expect(fetchMock).toHaveBeenCalledTimes(20);
  });
});
