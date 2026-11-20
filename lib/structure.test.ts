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

const RELAY = "app/api/import/route.ts";
const DRIVER_RULES = new Set(["no-restricted-imports", "no-restricted-syntax"]);

async function driverViolations(code: string, filePath: string) {
  const [result] = await new ESLint().lintText(code, { filePath });
  return result.messages.filter((m) => m.ruleId && DRIVER_RULES.has(m.ruleId));
}

const USES = [
  ["static import", 'import { Client } from "pg";'],
  ["subpath import", 'import pool from "mysql2/promise";'],
  ["re-export", 'export { Client } from "pg";'],
  ["dynamic import", 'export const load = () => import("mysql2/promise");'],
  ["require", 'export const pg = require("pg");'],
] as const;

describe("database drivers stay in the relay route", () => {
  it.each(USES)("refuses a %s outside the relay", async (_name, code) => {
    for (const file of ["lib/agent/run.ts", "components/ui/Button.tsx", "app/page.tsx"]) {
      expect(await driverViolations(code, file)).not.toHaveLength(0);
    }
  }, 60_000);

  it.each(USES)("allows a %s in the relay", async (_name, code) => {
    expect(await driverViolations(code, RELAY)).toHaveLength(0);
  }, 60_000);

  it.each([
    ["static import", 'import * as duckdb from "@duckdb/duckdb-wasm";'],
    ["dynamic import", 'export const load = () => import("@duckdb/duckdb-wasm");'],
  ])("keeps a DuckDB %s inside lib/duck", async (_name, code) => {
    expect(await driverViolations(code, "components/ui/Button.tsx")).not.toHaveLength(0);
    expect(await driverViolations(code, "lib/agent/run.ts")).not.toHaveLength(0);
    expect(await driverViolations(code, RELAY)).not.toHaveLength(0);
    expect(await driverViolations(code, "lib/duck/worker.ts")).toHaveLength(0);
  }, 60_000);

  it("keeps drivers out of lib/duck too", async () => {
    expect(await driverViolations('import { Client } from "pg";', "lib/duck/worker.ts")).not.toHaveLength(0);
  }, 60_000);

  it("does not flag packages that only resemble a driver", async () => {
    const code = 'import a from "pg-format"; import b from "mysql2-helpers";';
    expect(await driverViolations(code, "lib/agent/run.ts")).toHaveLength(0);
  }, 60_000);
});
