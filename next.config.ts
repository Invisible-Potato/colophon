import type { NextConfig } from "next";
import { securityHeaders } from "./lib/security-headers";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // The floating badge covers the sidebar while reviewing screens.
  devIndicators: false,
  // Says which framework and nothing a visitor needs.
  poweredByHeader: false,
  headers: async () => securityHeaders(process.env.NODE_ENV === "development"),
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
