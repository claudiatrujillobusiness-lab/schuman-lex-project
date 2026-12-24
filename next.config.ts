import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  // The public demo reads a prebuilt SQLite snapshot at runtime; ship it with every server route.
  outputFileTracingIncludes: {
    "/**": ["./data/public/**/*"],
  },
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
