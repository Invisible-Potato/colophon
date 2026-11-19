import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";

// Change the folder whenever make-parquet.py changes, so a stale file is not reused.
export const MILLION_ROW_PARQUET = path.join(process.cwd(), ".e2e-cache", "v2", "prices-1m.parquet");

export default function globalSetup() {
  if (existsSync(MILLION_ROW_PARQUET)) return;
  mkdirSync(path.dirname(MILLION_ROW_PARQUET), { recursive: true });
  execFileSync(
    "uv",
    ["run", "--project", "harness", "python", "e2e/make-parquet.py", MILLION_ROW_PARQUET],
    { stdio: "inherit" },
  );
}
