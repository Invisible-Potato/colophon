import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// The evaluation runner, not a test suite. `harness/run.py` starts it; `npm test` never does.
export default defineConfig({
  root: fileURLToPath(new URL("..", import.meta.url)),
  test: {
    include: ["harness/runner/**/*.eval.ts"],
    testTimeout: 0,
    hookTimeout: 300_000,
    // One question at a time, in order, so the free tier's per-minute limit holds.
    fileParallelism: false,
    reporters: ["default"],
  },
  resolve: {
    alias: { "server-only": fileURLToPath(new URL("../test/server-only.ts", import.meta.url)) },
  },
});
