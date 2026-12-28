import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

// Vercel takes the finished pages inside a build hook. These check that it never gets one without its script list.
type Build = { distDir: string };
type Adapter = { modifyConfig: (config: object, context: object) => Promise<object>; onBuildComplete: (build: Build) => Promise<void> };
const host = globalThis as { tookPage?: string };

let folder: string;
const page = () => path.join(folder, "server/route-cache/APP_PAGE/abc/$/index.html");
const load = async () => (await import("./build-adapter.mjs")).default as Adapter;

beforeEach(() => {
  vi.resetModules();
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  folder = mkdtempSync(path.join(tmpdir(), "colophon-build-"));
  mkdirSync(path.dirname(page()), { recursive: true });
  const hook = path.join(folder, "host.mjs");
  writeFileSync(
    hook,
    `import { readFileSync } from "node:fs";
     export default {
       name: "host",
       setting: "from the host",
       modifyConfig(config) { return { ...config, added: this.setting }; },
       async onBuildComplete() { globalThis.tookPage = readFileSync(${JSON.stringify(page())}, "utf8"); },
     };`,
  );
  vi.stubEnv("NEXT_ADAPTER_PATH", hook);
});
afterEach(() => {
  delete host.tookPage;
  rmSync(folder, { recursive: true, force: true });
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

it("locks the pages before the host takes them", async () => {
  writeFileSync(page(), "<html><head><title>x</title></head><body><script>start()</script></body></html>");
  await (await load()).onBuildComplete({ distDir: folder });
  expect(host.tookPage).toMatch(/<head><meta http-equiv="Content-Security-Policy" content="script-src 'self' 'wasm-unsafe-eval' 'sha256-[^']+'"\/>/);
  expect(host.tookPage).toBe(readFileSync(page(), "utf8"));
});

it("stops the build, and hands nothing over, when a page cannot be locked", async () => {
  const adapter = await load();
  await expect(adapter.onBuildComplete({ distDir: folder })).rejects.toThrow("No prebuilt pages found");
  writeFileSync(page(), "<html><body>no head</body></html>");
  await expect(adapter.onBuildComplete({ distDir: folder })).rejects.toThrow("has no <head>");
  expect(host.tookPage).toBeUndefined();
});

it("leaves the host's own configuration step working", async () => {
  expect(await (await load()).modifyConfig({ a: 1 }, {})).toEqual({ a: 1, added: "from the host" });
});
