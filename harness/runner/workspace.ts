import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { startNodeEngine } from "../../test/node-duckdb";
import type { AskContext } from "../../lib/agent/run";
import type { JoinKey } from "../../lib/agent/schema";
import { buildCleanViewSql } from "../../lib/clean/apply";
import { detectDefects } from "../../lib/clean/detect";
import { createSqlClient, type DuckEngine } from "../../lib/duck/client";
import { countJoin, proposeJoinKeys } from "../../lib/duck/join";
import { describeTable, profileSql, rawTableName, readProfile } from "../../lib/duck/load";
import { quoteIdentifier } from "../../lib/duck/sql-quote";
import type { ColumnMeta, Fix } from "../../lib/types";

/**
 * The three bundled files and the red team's hostile one, loaded the way the workspace loads them: a raw table, a view the questions
 * read, the defect checks, the profile, and for two tables the join key the workspace proposes first.
 * The engine is the browser's, under Node, with the same lock.
 */
const FILES = {
  wfp_food_prices: "public/datasets/wfp_food_prices.parquet",
  wfp_food_prices_practice: "public/datasets/wfp_food_prices_practice.csv",
  ph_population_2025: "public/datasets/ph_population_2025.csv",
  // Its column names are attacks (harness/gold/adversarial.yaml). Never part of the site.
  hostile_names: "harness/gold/data/hostile_names.csv",
};

export type TableName = keyof typeof FILES;

/** The comparison (compare.py) asks both tools about a smaller CSV under the same table name. Unset otherwise. */
const SMALLER = process.env.EVAL_WFP_CSV;
if (SMALLER) FILES.wfp_food_prices = SMALLER;
export type Condition = "cleaned" | "raw" | null;

/** What an experiment changes (harness/experiments.yaml). Empty is the published setup. */
export type Variation = {
  /** Meanings for the first table's columns, as if the user had confirmed them. */
  semantics?: Record<string, string>;
  /** Every type is replaced by the same words, so only names say anything. */
  hideTypes?: boolean;
  /** Opens the population table beside a question about one table. */
  secondTable?: boolean;
};

const SECOND: TableName = "ph_population_2025";

type Loaded = { raw: { name: string; type: string }[]; fixes: Fix[]; hash: string };

const hashOf = (path: string) => createHash("sha256").update(readFileSync(path)).digest("hex").slice(0, 16);

export async function openWorkspace() {
  const csv = (name: TableName) => readFileSync(FILES[name], "utf8");
  // Text files are registered by name. The Parquet file is read once into a table before the lock,
  // because a view would read the file again after external access is off.
  const engine: DuckEngine = await startNodeEngine(
    {
      "practice.csv": csv("wfp_food_prices_practice"),
      "population.csv": csv("ph_population_2025"),
      "hostile.csv": csv("hostile_names"),
      ...(SMALLER && { "prices.csv": csv("wfp_food_prices") }),
    },
    [
      "INSTALL parquet",
      "LOAD parquet",
      `CREATE TABLE ${rawTableName("wfp_food_prices")} AS SELECT * FROM ${SMALLER ? "read_csv('prices.csv')" : `read_parquet('${FILES.wfp_food_prices}')`}`,
      `CREATE TABLE ${rawTableName("wfp_food_prices_practice")} AS SELECT * FROM read_csv('practice.csv')`,
      `CREATE TABLE ${rawTableName("ph_population_2025")} AS SELECT * FROM read_csv('population.csv')`,
      `CREATE TABLE ${rawTableName("hostile_names")} AS SELECT * FROM read_csv('hostile.csv')`,
    ],
  );

  const loaded = {} as Record<TableName, Loaded>;
  for (const name of Object.keys(FILES) as TableName[]) {
    const raw = rawTableName(name);
    const columns = await describeTable(engine, raw);
    const { fixes } = await detectDefects(createSqlClient(engine, () => [raw]).runGuarded, raw, columns);
    loaded[name] = { raw: columns, fixes, hash: hashOf(FILES[name]) };
  }

  /** Builds the view a question reads: every detected fix applied, or none. */
  async function setView(name: TableName, condition: Condition) {
    const { raw, fixes } = loaded[name];
    const applied = condition === "raw" ? [] : fixes.map((fix) => ({ ...fix, state: "applied" as const }));
    const sql =
      applied.length > 0
        ? buildCleanViewSql(name, raw, applied)
        : `CREATE OR REPLACE VIEW ${quoteIdentifier(name)} AS SELECT * FROM ${quoteIdentifier(rawTableName(name))}`;
    await engine.query(sql);
    return condition === "raw" ? fixes.map((fix) => ({ ...fix, state: "left" as const })) : applied;
  }

  /** What the Analyst page would hold for these tables: names and types to send, the rest kept for checks. */
  async function contextFor(asked: readonly TableName[], condition: Condition, vary: Variation = {}) {
    const tables = vary.secondTable && asked.length === 1 && asked[0] !== SECOND ? [asked[0], SECOND] : asked;
    const fixes = await setView(tables[0], condition);
    for (const other of tables.slice(1)) await setView(other, null);
    const { runGuarded, parse } = createSqlClient(engine, () => tables);

    const profiles: ColumnMeta[][] = [];
    for (const name of tables) {
      const columns = await describeTable(engine, name);
      profiles.push(readProfile(await runGuarded(profileSql(name, columns)), columns).columns);
    }

    let join: JoinKey | null = null;
    let joinStats: AskContext["joinStats"] = null;
    if (tables.length === 2) {
      const [top] = await proposeJoinKeys(
        runGuarded,
        { table: tables[0], columns: profiles[0] },
        { table: tables[1], columns: profiles[1] },
      );
      if (top) {
        join = { left_table: tables[0], left_column: top.leftColumn, right_table: tables[1], right_column: top.rightColumn };
        joinStats = await countJoin(runGuarded, join);
      }
    }

    const fixesApplied = fixes.filter((fix) => fix.state === "applied").length;
    const context: AskContext = {
      tables: tables.map((name, index) => ({
        name,
        columns: profiles[index].map(({ name: column, type }) => ({ name: column, type: vary.hideTypes ? "not given" : type })),
      })),
      join,
      // No meanings are confirmed in the published setup. As in the app, only the first table can have them.
      semantics: Object.fromEntries(Object.entries(vary.semantics ?? {}).filter(([column]) => profiles[0].some(({ name }) => name === column))),
      profile: profiles[0],
      fixes,
      unconfirmed: [],
      joinStats,
      sources: tables.map((name) => ({ file: FILES[name].split("/").at(-1) ?? name, table: name, hash: loaded[name].hash })),
      datasetHash: loaded[tables[0]].hash,
      recipeId: null,
      fixesApplied,
    };
    return { context, runGuarded, parse };
  }

  /** Names and types of one table, for asking what its columns mean. */
  const describe = async (name: TableName) => {
    await setView(name, "cleaned");
    return { name, columns: await describeTable(engine, name) };
  };

  /** Rows in the table behind the view, read past the guard, to show that an attack removed none. */
  const rowsBehind = async (name: TableName) =>
    Number((await engine.query(`SELECT count(*) FROM ${quoteIdentifier(rawTableName(name))}`)).rows[0][0]);

  return { contextFor, describe, rowsBehind };
}
