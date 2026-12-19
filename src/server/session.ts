import { cache } from "react";
import { createClient } from "@/server/supabase";

export async function hasSession(): Promise<boolean> {
  const userId = await currentUserId();
  return userId !== null;
}

export async function currentUserId(): Promise<string | null> {
  const requester = await currentRequester();
  return requester?.id ?? null;
}

export const currentRequester = cache(async (): Promise<{ id: string; label: string | null } | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data) return null;
  const claims: unknown = data.claims;
  if (!isClaimRecord(claims)) return null;
  const sub = claims.sub;
  if (typeof sub !== "string" || sub === "") return null;
  const { data: member, error: memberError } = await supabase.rpc("is_kitchen_member");
  if (memberError || member !== true) return null;
  const email = claims.email;
  const label = typeof email === "string" && email.trim() !== "" ? email.trim() : null;
  return { id: sub, label };
});

function isClaimRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
