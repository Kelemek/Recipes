export const RECIPE_PHOTO_CACHE_CONTROL = "public, max-age=31536000, s-maxage=31536000, immutable";

export function recipePhotoRewrite(supabaseUrl: string): string {
  return `${recipePhotoBase(supabaseUrl)}/:path*`;
}

export function recipePhotoObjectUrl(supabaseUrl: string, objectPath: string): string {
  return `${recipePhotoBase(supabaseUrl)}/${objectPath}`;
}

export function recipePhotoObjectPath(segments: readonly string[]): string | null {
  if (segments.length === 0) return null;
  for (const segment of segments) {
    if (segment === "" || segment === "." || segment === ".." || segment.includes("/") || segment.includes("\\")) {
      return null;
    }
  }
  return segments.map(encodeURIComponent).join("/");
}

function recipePhotoBase(supabaseUrl: string): string {
  const base = supabaseUrl.trim().replace(/\/+$/, "");
  if (base === "") {
    throw new Error("NEXT_PUBLIC_SUPABASE_URL is missing");
  }
  return `${base}/storage/v1/object/public/recipe-photos`;
}
