import path from "node:path";
import type { NextConfig } from "next";
import { cacheHeaders } from "./lib/cache-headers";
import { securityHeaders } from "./lib/security-headers";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // The floating badge covers the sidebar while reviewing screens.
  devIndicators: false,
  // Says which framework and nothing a visitor needs.
  poweredByHeader: false,
  // Vercel takes the pages through a build hook, so ours runs first and locks them (scripts/build-adapter.mjs).
  adapterPath: process.env.NEXT_ADAPTER_PATH ? path.join(process.cwd(), "scripts/build-adapter.mjs") : undefined,
  headers: async () => [...securityHeaders(process.env.NODE_ENV === "development"), ...cacheHeaders()],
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
