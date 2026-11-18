// Copies the DuckDB engine from the installed package into public/, so the browser
// loads it from Colophon itself and its version always matches the lockfile.
import { copyFileSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const packageDir = path.join(root, "node_modules/@duckdb/duckdb-wasm");
const { version } = JSON.parse(readFileSync(path.join(packageDir, "package.json"), "utf8"));
const outputRoot = path.join(root, "public/duckdb");
const output = path.join(outputRoot, version);

rmSync(outputRoot, { recursive: true, force: true });
mkdirSync(output, { recursive: true });

for (const file of [
  "duckdb-eh.wasm",
  "duckdb-mvp.wasm",
  "duckdb-browser-eh.worker.js",
  "duckdb-browser-mvp.worker.js",
]) {
  copyFileSync(path.join(packageDir, "dist", file), path.join(output, file));
}

console.log(`Copied DuckDB-WASM ${version} to public/duckdb/${version}`);
