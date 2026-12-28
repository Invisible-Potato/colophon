import { readdirSync, readFileSync } from "node:fs";
import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

describe("server code stays on the server", () => {
  const files = readdirSync("lib/server").filter((name) => /\.(ts|tsx)$/.test(name) && !name.includes(".test."));

  it("has server code to check", () => {
    expect(files.length).toBeGreaterThan(0);
  });

  it.each(files)("lib/server/%s starts with import \"server-only\"", (name) => {
    const firstCode = readFileSync(`lib/server/${name}`, "utf8")
      .split("\n")
      .map((line) => line.trim())
      .find((line) => line && !line.startsWith("//"));
    expect(firstCode).toBe('import "server-only";');
  });
});

describe("code that runs in the browser builds no code of its own", () => {
  it("takes zod from lib/zod.ts, which switches its generated code off", () => {
    const direct = ["app", "components", "lib"]
      .flatMap((root) => readdirSync(root, { recursive: true, encoding: "utf8" }).map((name) => `${root}/${name.replaceAll("\\", "/")}`))
      .filter((file) => /\.tsx?$/.test(file) && /^import (?!type).*from "zod/m.test(readFileSync(file, "utf8")));
    expect(direct).toEqual(["lib/zod.ts"]);
  });
});

const RESTRICTED = new Set(["no-restricted-imports", "no-restricted-syntax"]);

async function violations(code: string, filePath: string) {
  const [result] = await new ESLint().lintText(code, { filePath });
  return result.messages.filter((m) => m.ruleId && RESTRICTED.has(m.ruleId));
}

describe("the engine has one door", () => {
  it.each([
    ["static import", 'import * as duckdb from "@duckdb/duckdb-wasm";'],
    ["subpath import", 'import x from "@duckdb/duckdb-wasm/dist/duckdb-browser.mjs";'],
    ["re-export", 'export { AsyncDuckDB } from "@duckdb/duckdb-wasm";'],
    ["dynamic import", 'export const load = () => import("@duckdb/duckdb-wasm");'],
    ["require", 'export const duckdb = require("@duckdb/duckdb-wasm");'],
  ])("keeps a DuckDB %s inside lib/duck", async (_name, code) => {
    for (const file of ["lib/agent/run.ts", "components/ui/Button.tsx", "app/api/ask/route.ts"]) {
      expect(await violations(code, file)).not.toHaveLength(0);
    }
    expect(await violations(code, "lib/duck/worker.ts")).toHaveLength(0);
  }, 60_000);
});
