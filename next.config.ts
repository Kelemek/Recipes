import type { NextConfig } from "next";
import { recipePhotoRewrite } from "./src/domain/photos";

function photoDestination(): string {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url) {
    throw new Error("NEXT_PUBLIC_SUPABASE_URL is missing");
  }
  return recipePhotoRewrite(url);
}

const nextConfig: NextConfig = {
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async rewrites() {
    return {
      beforeFiles: [],
      afterFiles: [],
      fallback: [
        {
          source: "/photos/:path*",
          destination: photoDestination(),
        },
      ],
    };
  },
};

export default nextConfig;
