import { formatCount } from "./format";

// The file sizes this workspace says it handles, chosen by the owner on 2026-12-04 (CLAUDE.md §10, decision 4)
// from the desktop perf table in docs/BUILD.md §16. At these sizes every budget in §17 held for both CSV and
// Parquet. Larger files still open; they get slower, and a check or the row count can be lost.
export const FILE_LIMITS = { megabytes: 150, rows: 1_000_000 } as const;

export const sizeLimitLabel = `${FILE_LIMITS.megabytes} MB`;
export const rowLimitLabel = `${formatCount(FILE_LIMITS.rows)} rows`;
