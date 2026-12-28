import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// The evaluation runner, not a test suite. `harness/run.py` starts it; `npm test` never does.
export default defineConfig({
  root: fileURLToPath(new URL("..", import.meta.url)),
  test: {
    include: ["harness/runner/**/*.eval.ts"],
    testTimeout: 0,
    // Long enough to wait out a busy spell while asking for column meanings.
    hookTimeout: 900_000,
    // One question at a time, in order, so the free tier's per-minute limit holds.
    fileParallelism: false,
    // DuckDB keeps a finished worker alive. Every answer is on disk by then, so do not wait 10 seconds for each.
    teardownTimeout: 1_000,
    reporters: ["default"],
  },
  resolve: {
    alias: { "server-only": fileURLToPath(new URL("../test/server-only.ts", import.meta.url)) },
  },
});
