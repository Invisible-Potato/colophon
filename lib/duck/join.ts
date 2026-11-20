import type { JoinStats } from "../agent/checks";
import type { JoinKey } from "../agent/schema";
import type { GuardedResult } from "./client";
import { quoteIdentifier } from "./sql-quote";

/**
 * Proposing a join key, in this tab: compare the distinct values of every compatible pair of
 * columns across the two tables, and propose the pair that shares the most. Nothing is sent.
 */
export type JoinProposal = {
  leftColumn: string;
  rightColumn: string;
  matched: number;
  leftDistinct: number;
  rightDistinct: number;
};

export const MAX_PAIRS = 60;
export const MAX_PROPOSALS = 5;

type Column = { name: string; type: string };
type Run = (sql: string) => Promise<GuardedResult>;

function keyKind(type: string) {
  if (/^VARCHAR/i.test(type)) return "text";
  if (/^U?(TINYINT|SMALLINT|INTEGER|BIGINT|HUGEINT)/i.test(type)) return "integer";
  if (/^DATE$/i.test(type)) return "date";
  return null;
}

/** Only columns of the same kind are compared, so text is never matched against a number. */
export function candidatePairs(left: readonly Column[], right: readonly Column[]) {
  const pairs: [Column, Column][] = [];
  for (const a of left) {
    const kind = keyKind(a.type);
    if (!kind) continue;
    for (const b of right) if (keyKind(b.type) === kind) pairs.push([a, b]);
  }
  return pairs.slice(0, MAX_PAIRS);
}

const distinctValues = (table: string, column: string) =>
  `SELECT DISTINCT CAST(${quoteIdentifier(column)} AS VARCHAR) AS v FROM ${quoteIdentifier(table)} WHERE ${quoteIdentifier(column)} IS NOT NULL`;

export function overlapSql(leftTable: string, leftColumn: string, rightTable: string, rightColumn: string) {
  return `WITH l AS (${distinctValues(leftTable, leftColumn)}),
r AS (${distinctValues(rightTable, rightColumn)})
SELECT (SELECT count(*) FROM l) AS left_distinct,
  (SELECT count(*) FROM r) AS right_distinct,
  (SELECT count(*) FROM l JOIN r ON l.v = r.v) AS matched`;
}

const firstRow = (outcome: GuardedResult) => {
  if (outcome.status !== "ok") return null;
  const row = outcome.result.rows[0];
  return row ? Object.fromEntries(outcome.result.columns.map(({ name }, index) => [name, Number(row[index] ?? 0)])) : null;
};

/** Pairs that share values, best first: the share of the smaller side that matches, then the count. */
export function rankProposals(proposals: readonly JoinProposal[]) {
  const share = (p: JoinProposal) => p.matched / Math.max(1, Math.min(p.leftDistinct, p.rightDistinct));
  return proposals
    .filter((proposal) => proposal.matched > 0)
    .sort((a, b) => share(b) - share(a) || b.matched - a.matched)
    .slice(0, MAX_PROPOSALS);
}

export async function proposeJoinKeys(
  run: Run,
  left: { table: string; columns: readonly Column[] },
  right: { table: string; columns: readonly Column[] },
) {
  const proposals: JoinProposal[] = [];
  for (const [a, b] of candidatePairs(left.columns, right.columns)) {
    const row = firstRow(await run(overlapSql(left.table, a.name, right.table, b.name)));
    if (!row) continue;
    proposals.push({
      leftColumn: a.name,
      rightColumn: b.name,
      matched: row.matched,
      leftDistinct: row.left_distinct,
      rightDistinct: row.right_distinct,
    });
  }
  return rankProposals(proposals);
}

export function joinStatsSql({ left_table, left_column, right_table, right_column }: JoinKey) {
  const a = quoteIdentifier(left_column);
  const b = quoteIdentifier(right_column);
  const L = quoteIdentifier(left_table);
  const R = quoteIdentifier(right_table);
  return `WITH l AS (${distinctValues(left_table, left_column)}),
r AS (${distinctValues(right_table, right_column)})
SELECT (SELECT count(*) FROM ${L}) AS left_rows,
  (SELECT count(*) FROM ${L} WHERE ${a} IS NULL OR CAST(${a} AS VARCHAR) NOT IN (SELECT v FROM r)) AS left_unmatched,
  (SELECT count(*) FROM ${R}) AS right_rows,
  (SELECT count(*) FROM ${R} WHERE ${b} IS NULL OR CAST(${b} AS VARCHAR) NOT IN (SELECT v FROM l)) AS right_unmatched`;
}

export async function countJoin(run: Run, key: JoinKey): Promise<JoinStats | null> {
  const row = firstRow(await run(joinStatsSql(key)));
  if (!row) return null;
  return {
    key,
    leftRows: row.left_rows,
    leftUnmatched: row.left_unmatched,
    rightRows: row.right_rows,
    rightUnmatched: row.right_unmatched,
  };
}
