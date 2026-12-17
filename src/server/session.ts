import { createClient } from "@/server/supabase";

export async function hasSession(): Promise<boolean> {
  const userId = await currentUserId();
  return userId !== null;
}

export async function currentUserId(): Promise<string | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data) return null;
  const sub = data.claims.sub;
  return typeof sub === "string" && sub !== "" ? sub : null;
}
