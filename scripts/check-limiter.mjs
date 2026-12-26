// Phase 3 acceptance: the rate limit holds across two server instances that share one store.
//
// Starts two `next start` servers on different ports against the Upstash store in .env.local,
// with a small limit and keys of their own, then sends one burst split across both at once.
// The model key is replaced by an invalid one, so the provider refuses every call and no
// quota is spent. Run `npm run build` first.
import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";

const PORTS = [3101, 3102];
const LIMIT = 5;
const REQUESTS = 12;
const prefix = `check:${Date.now()}`;

if (!existsSync(".next/BUILD_ID")) {
  console.error("No production build found. Run `npm run build` first.");
  process.exit(1);
}

const servers = PORTS.map((port) =>
  spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(port)], {
    env: {
      ...process.env,
      MODEL_API_KEY: "limiter-check-invalid-key",
      ASK_DAILY_LIMIT: String(LIMIT),
      ASK_BURST_LIMIT: "100",
      ASK_LIMIT_PREFIX: prefix,
    },
    stdio: "ignore",
  }),
);

function stop() {
  for (const server of servers) {
    if (server.exitCode !== null) continue;
    if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(server.pid), "/T", "/F"], { stdio: "ignore" });
    else server.kill();
  }
}

async function waitFor(port) {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    try {
      await fetch(`http://localhost:${port}/`);
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
  throw new Error(`The server on port ${port} did not start.`);
}

// The shape AskRequest in lib/agent/schema.ts accepts. A malformed request is refused before it is counted.
const body = JSON.stringify({
  purpose: "plan",
  question: "How many rows are there?",
  tables: [{ table: "check", schema: [{ column: "a", type: "VARCHAR" }] }],
  join: null,
  semantics: {},
  rows_included: 0,
});

const ask = (port, address) =>
  fetch(`http://localhost:${port}/api/ask`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": address },
    body,
  }).then((response) => response.status);

try {
  await Promise.all(PORTS.map(waitFor));
  // 203.0.113.0/24 is reserved for documentation, so it is nobody's real address.
  const statuses = await Promise.all(
    Array.from({ length: REQUESTS }, (_, index) => ask(PORTS[index % PORTS.length], "203.0.113.7")),
  );
  const limited = statuses.filter((status) => status === 429).length;
  const passed = statuses.filter((status) => status !== 429);
  const other = await ask(PORTS[1], "203.0.113.8");

  console.log(`Sent ${REQUESTS} requests at once, split across ports ${PORTS.join(" and ")}, limit ${LIMIT}.`);
  console.log(`Let through: ${passed.length} (statuses ${[...new Set(passed)].join(", ")}). Refused with 429: ${limited}.`);
  console.log(`A different address afterwards: ${other}.`);

  const ok =
    passed.length === LIMIT &&
    limited === REQUESTS - LIMIT &&
    passed.every((status) => status === 502) &&
    other !== 429;
  console.log(ok ? "PASS: both instances counted against one shared limit." : "FAIL: see the counts above.");
  process.exitCode = ok ? 0 : 1;
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  stop();
}
