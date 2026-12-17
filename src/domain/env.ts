export function requireSupabaseEnv(): { url: string; key: string } {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "";
  const publishable = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ?? "";
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? "";
  const key = publishable !== "" ? publishable : anon;
  if (url === "" || key === "") {
    throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or a Supabase publishable key");
  }
  return { url, key };
}
