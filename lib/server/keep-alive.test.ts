import { existsSync, readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const set = vi.hoisted(() => vi.fn());
vi.mock("@upstash/redis", () => ({
  Redis: class {
    set = set;
  },
}));

const call = async (authorization?: string) => {
  const { GET } = await import("../../app/api/keep-alive/route");
  return GET(new Request("http://localhost/api/keep-alive", { headers: authorization ? { authorization } : {} }));
};

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://store.test");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "token-for-tests");
  vi.stubEnv("CRON_SECRET", "secret-for-tests");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  set.mockReset();
});

describe("the daily call that keeps the free store from being deleted", () => {
  it("writes once when Vercel calls", async () => {
    expect((await call("Bearer secret-for-tests")).status).toBe(200);
    expect(set).toHaveBeenCalledOnce();
  });

  it.each([undefined, "Bearer wrong", "secret-for-tests", "Bearer "])("refuses a stranger sending %s", async (header) => {
    expect((await call(header)).status).toBe(401);
    expect(set).not.toHaveBeenCalled();
  });

  it.each(["Bearer ", "Bearer undefined", undefined])("refuses everyone when no secret is set, even %s", async (header) => {
    vi.stubEnv("CRON_SECRET", "");
    expect((await call(header)).status).toBe(401);
    expect(set).not.toHaveBeenCalled();
  });

  it("reports a store it cannot reach, and logs no address or token", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    set.mockRejectedValue(new TypeError("fetch failed: store.test token-for-tests"));
    expect((await call("Bearer secret-for-tests")).status).toBe(503);
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/store\.test|token-for-tests/);
  });

  it("is scheduled at a route that exists, once a day, which is all the free plan allows", () => {
    const { crons } = JSON.parse(readFileSync("vercel.json", "utf8")) as { crons: { path: string; schedule: string }[] };
    expect(crons).toHaveLength(1);
    expect(existsSync(`app${crons[0].path}/route.ts`)).toBe(true);
    expect(crons[0].schedule).toMatch(/^\d+ \d+ \* \* \*$/);
  });
});
