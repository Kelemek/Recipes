export function recipePhotoRewrite(supabaseUrl: string): string {
  const base = supabaseUrl.trim().replace(/\/+$/, "");
  if (base === "") {
    throw new Error("NEXT_PUBLIC_SUPABASE_URL is missing");
  }
  return `${base}/storage/v1/object/public/recipe-photos/:path*`;
}
