import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // Pin the project root (the parent folder has its own lockfile for the old CLI scraper).
  outputFileTracingRoot: import.meta.dirname,
  // ioredis/bullmq are server-only Node packages; keep them out of the bundle.
  serverExternalPackages: ["bullmq", "ioredis", "playwright"],
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    root: import.meta.dirname,
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
