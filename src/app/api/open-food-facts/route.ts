import { NextResponse } from "next/server";
import {
  OPEN_FOOD_FACTS_USER_AGENT,
  decideOpenFoodFactsLookup,
  normalizeProductBarcode,
  openFoodFactsProductUrl,
  openFoodFactsMessage,
} from "@/domain/open-food-facts";
import { currentUserId, hasSession } from "@/server/session";
import { allowOpenFoodFactsLookup } from "@/server/off-rate-limit";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const signedIn = await hasSession();
  const userId = signedIn ? await currentUserId() : null;
  if (signedIn && userId !== null && !allowOpenFoodFactsLookup(userId)) {
    return NextResponse.json(
      { error: openFoodFactsMessage.rateLimit },
      { status: 429, headers: { "cache-control": "no-store" } },
    );
  }
  const barcode = new URL(request.url).searchParams.get("barcode") ?? "";
  const normalized = signedIn ? normalizeProductBarcode(barcode) : null;
  const upstream = normalized ? await loadOpenFoodFacts(normalized) : null;
  const decision = decideOpenFoodFactsLookup({ signedIn, barcode, upstream });
  return NextResponse.json(decision.body, {
    status: decision.status,
    headers: { "cache-control": "no-store" },
  });
}

async function loadOpenFoodFacts(barcode: string): Promise<{ status: number; body: unknown } | null> {
  try {
    const response = await fetch(openFoodFactsProductUrl(barcode), {
      headers: {
        accept: "application/json",
        "user-agent": OPEN_FOOD_FACTS_USER_AGENT,
      },
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    return { status: response.status, body: await response.json().catch(() => null) };
  } catch {
    return null;
  }
}
