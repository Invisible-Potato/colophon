import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const limit = vi.hoisted(() => vi.fn());
vi.mock("@upstash/redis", () => ({ Redis: class {} }));
vi.mock("@upstash/ratelimit", () => ({
  Ratelimit: class {
    static fixedWindow = () => "fixed";
    static slidingWindow = () => "sliding";
    limit = limit;
  },
}));

const request = () => new Request("http://localhost/api/ask", { headers: { "x-forwarded-for": "203.0.113.7" } });
const load = async () => (await import("./ratelimit")).takeRequest;

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://store.test");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "token-for-tests");
  vi.stubEnv("DAILY_SALT", "salt-for-tests");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  limit.mockReset();
});

describe("the shared rate limit fails closed", () => {
  it("lets a counted request through", async () => {
    limit.mockResolvedValue({ success: true, remaining: 24 });
    expect(await (await load())(request())).toEqual({ ok: true, remaining: 24 });
  });

  it("refuses with a reason when the store cannot be reached, and logs no address or token", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    limit.mockRejectedValue(new TypeError("fetch failed: store.test token-for-tests"));
    expect(await (await load())(request())).toMatchObject({ ok: false, status: 503, message: expect.stringMatching(/not called/) });
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/store\.test|token-for-tests/);
  });

  it("refuses when the store times out, although the library reports success", async () => {
    limit.mockResolvedValue({ success: true, remaining: 0, reason: "timeout" });
    expect(await (await load())(request())).toMatchObject({ ok: false, status: 503 });
  });

  it("refuses when the second counter times out", async () => {
    limit.mockResolvedValueOnce({ success: true, remaining: 5 }).mockResolvedValueOnce({ success: true, remaining: 0, reason: "timeout" });
    expect(await (await load())(request())).toMatchObject({ ok: false, status: 503 });
  });

  it("refuses when no store is set up", async () => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
    expect(await (await load())(request())).toMatchObject({ ok: false, status: 503 });
    expect(limit).not.toHaveBeenCalled();
  });
});
