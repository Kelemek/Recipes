import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Larson recipes",
    short_name: "Recipes",
    description: "Family recipe search, meal planner, grocery list, and restaurant orders.",
    start_url: "/",
    display: "standalone",
    background_color: "#1E2D3D",
    theme_color: "#1E2D3D",
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
      },
    ],
  };
}