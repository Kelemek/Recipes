import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { usdaSearchMessage } from "@/domain/usda";
import { GET } from "@/app/api/usda-search/route";

const session = vi.hoisted(() => ({
  hasSession: vi.fn(async () => true),
}));

vi.mock("@/server/session", () => ({
  hasSession: session.hasSession,
}));

function call(query: string) {
  return GET(new Request(`http://localhost/api/usda-search?q=${encodeURIComponent(query)}`));
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("GET /api/usda-search", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    session.hasSession.mockReset();
    session.hasSession.mockResolvedValue(true);
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    delete process.env.USDA_FDC_API_KEY;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.USDA_FDC_API_KEY;
  });

  test("rejects a signed-out caller before it calls USDA", async () => {
    session.hasSession.mockResolvedValue(false);
    const response = await call("milk");
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: usdaSearchMessage.signIn });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("rejects a blank or overlong query without calling USDA", async () => {
    expect((await call("   ")).status).toBe(400);
    expect((await call("a".repeat(101))).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("returns cleaned foods and keeps the API key out of the JSON", async () => {
    process.env.USDA_FDC_API_KEY = "unit-test-key";
    fetchMock.mockResolvedValue(
      jsonResponse(200, {
        foods: [
          { description: "KRAFT, MACARONI &amp; CHEESE", brandName: "KRAFT", packageWeight: "8 OZ" },
          { description: "MACARONI & CHEESE", brandName: "Kraft", packageWeight: "8 oz" },
        ],
      }),
    );

    const response = await call("macaroni");
    const body: unknown = await response.json();
    expect(response.status).toBe(200);
    expect(body).toEqual({
      items: [{ name: "Macaroni & Cheese", brand: "Kraft", packageSize: "8 oz" }],
    });
    expect(JSON.stringify(body)).not.toContain("unit-test-key");
    expect(response.headers.get("cache-control")).toBe("no-store");

    const url = new URL(String(fetchMock.mock.calls[0]?.[0]));
    expect(url.searchParams.get("requireAllWords")).toBe("true");
    expect(url.searchParams.get("api_key")).toBe("unit-test-key");
    expect(url.searchParams.getAll("dataType")).toContain("Branded");
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  test("uses DEMO_KEY when USDA_FDC_API_KEY is unset", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { foods: [] }));
    const response = await call("milk");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ items: [] });
    const url = new URL(String(fetchMock.mock.calls[0]?.[0]));
    expect(url.searchParams.get("api_key")).toBe("DEMO_KEY");
  });

  test("turns an upstream rate limit into 429 and a network failure into 502", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(429, { error: { code: "OVER_RATE_LIMIT" } }));
    const limited = await call("milk");
    expect(limited.status).toBe(429);
    expect(await limited.json()).toEqual({ error: usdaSearchMessage.rateLimit });

    fetchMock.mockRejectedValueOnce(new Error("down"));
    const failed = await call("milk");
    expect(failed.status).toBe(502);
    expect(await failed.json()).toEqual({ error: usdaSearchMessage.failed });
  });
});
