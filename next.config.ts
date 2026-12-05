import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Pin the project root (the parent folder has its own lockfile for the old CLI scraper).
  outputFileTracingRoot: import.meta.dirname,
  // Browser automation packages must stay plain Node modules, not bundled.
  serverExternalPackages: ["@sparticuz/chromium", "playwright-core"],
  // Files these packages load at runtime, which the tracer can't see: the serverless Chromium binary
  // (brotli files), and playwright-core's browsers.json and other data files. Without them the
  // search function crashes with a 500 on Vercel even though `next start` works locally.
  outputFileTracingIncludes: {
    "/api/search": ["./node_modules/@sparticuz/chromium/bin/**", "./node_modules/playwright-core/**"],
  },
  // Local Chromium builds are big and never used on Vercel.
  outputFileTracingExcludes: {
    "/api/search": ["./node_modules/playwright-core/.local-browsers/**"],
  },
  // Sign-in lives in a popup on the home page; old page links open it instead.
  redirects: async () =>
    (["login", "signup", "forgot-password", "reset-password"] as const).map((page) => ({
      source: `/${page}`,
      destination: `/?auth=${{ login: "login", signup: "signup", "forgot-password": "forgot", "reset-password": "reset" }[page]}`,
      permanent: false,
    })),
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
