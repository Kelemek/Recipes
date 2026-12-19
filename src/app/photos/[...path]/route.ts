import { requireSupabaseEnv } from "@/domain/env";
import {
  RECIPE_PHOTO_CACHE_CONTROL,
  recipePhotoObjectPath,
  recipePhotoObjectUrl,
} from "@/domain/photos";

export async function GET(
  _request: Request,
  context: { params: Promise<{ path: string[] }> },
) {
  const { path } = await context.params;
  const objectPath = recipePhotoObjectPath(path);
  if (objectPath === null) {
    return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  }
  const { url } = requireSupabaseEnv();
  const upstream = await fetch(recipePhotoObjectUrl(url, objectPath), { redirect: "manual" });
  if (!upstream.ok || upstream.body === null) {
    return new Response(null, {
      status: upstream.ok ? 502 : upstream.status,
      headers: { "Cache-Control": "no-store" },
    });
  }
  const headers = new Headers();
  const contentType = upstream.headers.get("content-type");
  if (contentType) headers.set("Content-Type", contentType);
  headers.set("Cache-Control", RECIPE_PHOTO_CACHE_CONTROL);
  return new Response(upstream.body, { status: 200, headers });
}
