import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Pin the project root (the parent folder has its own lockfile for the old CLI scraper).
  outputFileTracingRoot: import.meta.dirname,
  // Browser automation packages must stay plain Node modules, not bundled.
  serverExternalPackages: ["@sparticuz/chromium", "playwright-core"],
  // The serverless Chromium binary (brotli files) is loaded at runtime, so the tracer can't see it.
  outputFileTracingIncludes: {
    "/api/search": ["./node_modules/@sparticuz/chromium/bin/**"],
  },
  // Local Chromium builds are big and never used on Vercel.
  outputFileTracingExcludes: {
    "/api/search": ["./node_modules/playwright-core/.local-browsers/**"],
  },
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
