import { NextResponse } from "next/server";
import { USDA_QUERY_MAX, decideUsdaSearch, usdaSearchUrl } from "@/domain/usda";
import { hasSession } from "@/server/session";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const signedIn = await hasSession();
  const query = new URL(request.url).searchParams.get("q") ?? "";
  const upstream = signedIn ? await loadUsda(query) : null;
  const decision = decideUsdaSearch({ signedIn, query, upstream });
  return NextResponse.json(decision.body, {
    status: decision.status,
    headers: { "cache-control": "no-store" },
  });
}

async function loadUsda(query: string): Promise<{ status: number; body: unknown } | null> {
  const trimmed = query.trim();
  if (trimmed === "" || trimmed.length > USDA_QUERY_MAX) return null;
  const apiKey = process.env.USDA_FDC_API_KEY || "DEMO_KEY";
  try {
    const response = await fetch(usdaSearchUrl(trimmed, apiKey), {
      headers: { accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    return { status: response.status, body: await response.json().catch(() => null) };
  } catch {
    return null;
  }
}
