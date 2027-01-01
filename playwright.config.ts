import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;

export default defineConfig({
  testDir: "./e2e",
  // The size and row measurements run on their own: npm run perf.
  testIgnore: "perf/**",
  globalSetup: "./e2e/global-setup.ts",
  fullyParallel: true,
  // Most tests start a 34 MB engine. Eight at once on a 16-thread computer slowed each other until some timed out;
  // five finish sooner, 2.0 minutes against 2.6 to 3.5. GitHub's smaller machines keep Playwright's own choice.
  workers: process.env.CI ? undefined : 5,
  forbidOnly: Boolean(process.env.CI),
  reporter: "list",
  use: { baseURL: `http://localhost:${PORT}` },
  projects: [
    { name: "chromium", use: devices["Desktop Chrome"] },
    { name: "firefox", use: devices["Desktop Firefox"] },
    // The engine Safari uses, on Mac and iPhone.
    { name: "webkit", use: devices["Desktop Safari"] },
  ],
  webServer: {
    command: `npm run build && npm run start -- -p ${PORT}`,
    url: `http://localhost:${PORT}/analyst`,
    env: { COLOPHON_UI_REVIEW: "1" },
    timeout: 180_000,
    reuseExistingServer: false,
  },
});
