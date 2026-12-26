import { defineConfig } from "@playwright/test";

// The size and row limit measurements (BUILD.md §16). Run with `npm run perf`; never part of CI.
const PORT = 3200;

export default defineConfig({
  testDir: ".",
  testMatch: "limits.spec.ts",
  workers: 1,
  reporter: "list",
  timeout: 0,
  // Each test sets its own overall limit; a single step that hangs fails after a minute.
  use: { baseURL: `http://localhost:${PORT}`, actionTimeout: 60_000 },
  webServer: {
    command: `npm run build && npm run start -- -p ${PORT}`,
    url: `http://localhost:${PORT}/dataset`,
    timeout: 300_000,
    reuseExistingServer: true,
  },
});
