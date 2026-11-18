import type { StatusKind } from "../status";

// Example content from the design board. The workspace labels all of it as sample data.
export type SqlExampleId = "ok" | "blocked" | "failed";

export const sqlExamples: Record<
  SqlExampleId,
  { label: string; lines: string[]; status: StatusKind; guard: string; timing: string }
> = {
  ok: {
    label: "A query that runs",
    lines: [
      "-- average price per district, 2025",
      "select   district,",
      "         round(avg(price), 2) as avg_price,",
      "         count(*) as records",
      "from     prices",
      "where    commodity = 'Rice, regular milled'",
      "group by district",
      "order by avg_price desc",
      "limit    5",
    ],
    status: "good",
    guard: "One read-only SELECT. The guard passed it",
    timing: "1 statement · 412 ms · 86,204 rows scanned",
  },
  blocked: {
    label: "One the guard blocks",
    lines: ["-- try to change the data", "delete from prices", "where  district = 'Bulacan'"],
    status: "critical",
    guard: "Blocked by the guard. Not sent to the engine",
    timing: "1 statement · refused in 2 ms",
  },
  failed: {
    label: "One with a mistake",
    lines: ["-- column name guessed wrong", "select   region_name, avg(price)", "from     prices", "group by region_name"],
    status: "good",
    guard: "The guard passed it. The engine rejected it",
    timing: "1 statement · failed in 38 ms",
  },
};

export const sqlTableColumns = [
  { name: "district", type: "VARCHAR" },
  { name: "market", type: "VARCHAR" },
  { name: "commodity", type: "VARCHAR" },
  { name: "price_dt", type: "DATE" },
  { name: "price", type: "DOUBLE" },
  { name: "unit", type: "VARCHAR" },
  { name: "currency", type: "VARCHAR" },
  { name: "source", type: "VARCHAR" },
];

export type SqlResultRow = { district: string; price: string; records: string };

export const sqlResultRows: readonly SqlResultRow[] = [
  { district: "Nueva Ecija", price: "64.60", records: "4,814" },
  { district: "Pangasinan", price: "60.90", records: "4,160" },
  { district: "Tarlac", price: "57.20", records: "3,106" },
  { district: "Bulacan", price: "56.30", records: "5,476" },
  { district: "Laguna", price: "55.10", records: "2,504" },
];

export const sqlGuardError = `GuardError: statement type DELETE is not allowed
  allowed: SELECT · WITH
  refused at: statement 1, token 1`;

export const sqlEngineError = `Binder Error: no column named "region_name"
  did you mean: district · market
  LINE 2: select   region_name, avg(price)`;

export type SqlToken = { text: string; kind: "keyword" | "string" | "comment" | "plain" };

const KEYWORDS = /\b(select|from|where|group by|order by|limit|as|desc|delete|round|avg|count)\b/g;

/** Splits one line for display colouring. It does not validate SQL; the guard does that. */
export function tokenizeSqlLine(line: string): SqlToken[] {
  if (line.startsWith("--")) return [{ text: line, kind: "comment" }];
  const tokens: SqlToken[] = [];
  line.split(/('[^']*')/).forEach((part) => {
    if (part.startsWith("'")) {
      tokens.push({ text: part, kind: "string" });
      return;
    }
    let cursor = 0;
    for (const match of part.matchAll(KEYWORDS)) {
      if (match.index > cursor) tokens.push({ text: part.slice(cursor, match.index), kind: "plain" });
      tokens.push({ text: match[0], kind: "keyword" });
      cursor = match.index + match[0].length;
    }
    if (cursor < part.length) tokens.push({ text: part.slice(cursor), kind: "plain" });
  });
  return tokens;
}
