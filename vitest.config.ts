import { fileURLToPath } from "node:url";
import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    exclude: [...configDefaults.exclude, "e2e/**"],
  },
  resolve: {
    alias: {
      // server-only throws outside a React server build. Tests import lib/server directly.
      "server-only": fileURLToPath(new URL("./test/server-only.ts", import.meta.url)),
      // The same shortcut as tsconfig.json, for tests that load a route.
      "@": fileURLToPath(new URL(".", import.meta.url)).replace(/[\\/]$/, ""),
    },
  },
});
