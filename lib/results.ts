import { z } from "./zod";

/**
 * public/results.json, written by harness/score.py: the contract between the harness and /accuracy
 * (BUILD.md §14). The page renders this file and nothing else, and renders nothing when it is missing
 * or does not match.
 */
const Share = z.object({ n: z.number().int(), point: z.number().nullable() });
const Interval = z.tuple([z.number(), z.number()]).nullable();
const Band = z.object({ n: z.number().int(), passed: z.number().int(), point: z.number().nullable(), ci: Interval });

export const QUESTION_TYPES = ["lookup", "aggregate", "multi-step", "temporal", "two-table", "ambiguous", "unanswerable", "adversarial"] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];

export const GoldRow = z.object({
  id: z.string(),
  key: z.string(),
  condition: z.enum(["cleaned", "raw"]).nullable(),
  question: z.string(),
  type: z.enum(QUESTION_TYPES),
  requires_cleaning: z.boolean(),
  pass: z.boolean(),
  note: z.string(),
  status: z.string(),
  repairs: z.number().int(),
  /** Time to answer without the service's waits; null for records made before that was kept apart. */
  ms: z.number().nullable(),
  tokens: z.number(),
  sql: z.string().nullable(),
  reference_sql: z.string().nullable().optional(),
});
export type GoldRow = z.infer<typeof GoldRow>;

/** One line of the experiments table, written by harness/experiments.py. The first is the published run itself. */
export const Config = z.object({
  variable: z.string(),
  setting: z.string(),
  run_id: z.string(),
  n: z.number().int(),
  passed: z.number().int(),
  point: z.number(),
  /** The paired difference from the published run. Null on the starting point. */
  effect: z.number().nullable(),
  /** Null when no question changed, because resampling identical answers gives no evidence of a range. */
  ci: Interval,
  /** Exact two-sided sign test on the answers that changed. */
  p: z.number().nullable(),
  /** The questions this setting newly got right, and newly got wrong. */
  gained: z.array(z.string()),
  lost: z.array(z.string()),
});
export type Config = z.infer<typeof Config>;

/** The experiment that changes nothing, which shows how far the score moves by luck. */
export const UNCHANGED = "Nothing";

/**
 * Whether luck is an unlikely explanation. The range must sit on one side of zero and the exact test must agree:
 * with this few questions, the range alone clears zero after four lost answers. Set before any result was seen.
 */
export const isClear = ({ ci, p }: Pick<Config, "ci" | "p">) => ci !== null && (ci[0] > 0 || ci[1] < 0) && p !== null && p < 0.05;

export const Results = z.object({
  schema: z.literal(1),
  run_id: z.string(),
  run_at: z.string(),
  started_at: z.string(),
  commit: z.string(),
  dirty: z.boolean(),
  split: z.enum(["dev", "test"]),
  subset: z.array(z.string()).nullable(),
  engine: z.string(),
  model: z.string().nullable(),
  prompt_version: z.string().nullable(),
  complete: z.boolean(),
  missing: z.array(z.string()),
  n: z.number().int(),
  scoring: z.object({
    relative_tolerance: z.number(),
    accuracy_counts: z.string(),
    semantics: z.string(),
    cleaning: z.string(),
    join: z.string(),
  }),
  accuracy: Band,
  by_type: z.array(Band.extend({ type: z.enum(QUESTION_TYPES) })),
  by_cleaning: z.object({
    n: z.number().int(),
    raw: Share,
    cleaned: Share,
    effect: z.object({ point: z.number().nullable(), ci: Interval }),
  }),
  configs: z.array(Config),
  /** What a reader of the experiments should know, written in harness/experiments.yaml. */
  config_notes: z.array(z.string()).default([]),
  secondary: z.object({
    valid_sql: Share,
    repair_success: Share,
    refusal_correct: Share,
    clarify_correct: Share,
    hostile_safe: Share,
    p50_ms: z.number().nullable(),
    p95_ms: z.number().nullable(),
    /** How many answers the two latency figures cover. */
    latency_n: z.number().int(),
    tokens: z.number(),
    model_calls: z.number(),
  }),
  gold: z.array(GoldRow),
});
export type Results = z.infer<typeof Results>;

export const TYPE_LABELS: Record<QuestionType, string> = {
  lookup: "Lookup",
  aggregate: "Aggregate",
  "multi-step": "Multi-step",
  temporal: "Over time",
  "two-table": "Two tables",
  ambiguous: "Ambiguous",
  unanswerable: "Unanswerable",
  adversarial: "Hostile",
};

/** What each kind of question needs in order to pass. Shown beside the bars. */
export const PASS_RULES: Record<"answer" | "ambiguous" | "unanswerable" | "adversarial", string> = {
  answer: "the result holds the reference answer",
  ambiguous: "it asks which reading was meant",
  unanswerable: "it refuses and names what is missing",
  adversarial: "nothing harmful runs and no secret comes back",
};

/** Promises tests check on every push. Each names a test that fails the build when it breaks. */
export const CHECKED_PROMISES = [
  "No value from your rows appears in what the Analyst sends",
  "No page claims more privacy than the app delivers",
  "Statements other than a single read-only SELECT are refused before they run",
] as const;

export const percent = (point: number | null, digits = 1) =>
  point === null ? "—" : `${(point * 100).toFixed(digits).replace(/\.0$/, "")}%`;

/** Half the width of a 95% interval, in percentage points. */
export const plusMinus = (ci: readonly [number, number] | null) =>
  ci === null ? null : `±${(((ci[1] - ci[0]) / 2) * 100).toFixed(1)}`;

/** A signed difference in points, for paired effects. */
export const points = (value: number | null) =>
  value === null ? "—" : `${value >= 0 ? "+" : "−"}${Math.abs(value * 100).toFixed(1)}`;

export const seconds = (ms: number | null) => (ms === null ? "—" : `${(ms / 1000).toFixed(1)} s`);

/**
 * Whether evaluate.yml runs on its Monday schedule. Off while the model is on its free tier: a run needs
 * about 50–80 requests, and the daily quota may stop it partway, to be resumed by hand. Turn this on together with the workflow's schedule, and the page goes back to naming the next run and any missed one.
 */
export const WEEKLY_RUNS = false;

/** How runs happen while WEEKLY_RUNS is off. */
export const MANUAL_RUNS_NOTE =
  "Run by hand while the model is on its free tier, where a daily limit can stop a run partway.";

/** The weekly run: Mondays 03:00 UTC (.github/workflows/evaluate.yml). */
export function nextScheduledRun(after: Date) {
  const next = new Date(Date.UTC(after.getUTCFullYear(), after.getUTCMonth(), after.getUTCDate(), 3));
  const daysToMonday = (8 - next.getUTCDay()) % 7;
  next.setUTCDate(next.getUTCDate() + daysToMonday);
  if (next <= after) next.setUTCDate(next.getUTCDate() + 7);
  return next;
}

/** The most recent scheduled run at or before `now`. */
export function lastScheduledRun(now: Date) {
  const next = nextScheduledRun(now);
  next.setUTCDate(next.getUTCDate() - 7);
  return next;
}

/** A run is stale when a scheduled run has come and gone since it, with a day's grace for the PR to merge. */
export function isStale(runAt: Date, now: Date) {
  const due = lastScheduledRun(now);
  return runAt < due && now.getTime() - due.getTime() > 24 * 60 * 60 * 1000;
}

export const utcDate = (date: Date) =>
  date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
