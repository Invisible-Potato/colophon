import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BROWSER_EXTENSIONS, DUCKDB_ENGINE_VERSION, DUCKDB_PACKAGE_VERSION } from "./config";

describe("DuckDB versions stay together", () => {
  it("matches the exact npm pin", () => {
    const manifest = JSON.parse(readFileSync("package.json", "utf8"));
    expect(manifest.dependencies["@duckdb/duckdb-wasm"]).toBe(DUCKDB_PACKAGE_VERSION);
  });

  it("matches the evaluation harness engine", () => {
    expect(readFileSync("harness/pyproject.toml", "utf8")).toContain(
      `duckdb==${DUCKDB_ENGINE_VERSION.slice(1)}`,
    );
  });

  it.each(
    ["wasm_eh", "wasm_mvp"].flatMap((platform) =>
      BROWSER_EXTENSIONS.map((extension) => [platform, extension] as const),
    ),
  )("has the vendored %s %s extension", (platform, extension) => {
    const file = `public/duckdb-ext/${DUCKDB_ENGINE_VERSION}/${platform}/${extension}.duckdb_extension.wasm`;
    expect(existsSync(file)).toBe(true);
    expect(readFileSync(file).subarray(0, 4).toString("latin1")).toBe("\0asm");
  });
});
