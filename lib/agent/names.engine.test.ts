import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { startNodeEngine } from "../../test/node-duckdb";
import { createSqlClient } from "../duck/client";
import { describeTable } from "../duck/load";
import { askWithName, closest, foundNothing, knownAs, offerNames, quoted, readNameSearches, withName, type NameDeps } from "./names";
import { findNames } from "./other-names";
import { askQuestion, type AgentRun, type AskContext } from "./run";
import type { NamesResponse, PlanReply } from "./schema";

const TABLE = "food";
let context: AskContext;
let deps: NameDeps;
/** Every statement the engine was asked to run. */
let ran: string[] = [];

beforeAll(async () => {
  // The practice copy: real WFP names, in rows the published figures do not use.
  const csv = readFileSync("public/datasets/wfp_food_prices_practice.csv", "utf8");
  const engine = await startNodeEngine({ "food.csv": csv }, [
    `CREATE TABLE ${TABLE} AS SELECT * FROM read_csv('food.csv')`,
    `CREATE TABLE odd AS SELECT * FROM (VALUES ('Crème brûlée', '100% juice', 'O''Brien', 'National Capital region', 1), ('Flan', 'cola', 'Smith', 'Region I', 2)) t(dish, drink, cook, region, n)`,
  ]);
  const tables = await Promise.all(
    [TABLE, "odd"].map(async (name) => ({ name, columns: (await describeTable(engine, name)).map(({ name: column, type }) => ({ name: column, type })) })),
  );
  context = { tables, join: null, semantics: {}, datasetHash: "0123456789abcdef", recipeId: null, fixesApplied: 0 };
  const client = createSqlClient(engine, () => [TABLE, "odd"]);
  deps = {
    run: async (sql) => {
      ran.push(sql);
      return { outcome: await client.runGuarded(sql), ms: 1 };
    },
    parse: client.parse,
  };
}, 60_000);

const reply = (sql: string): PlanReply => ({
  understanding: "",
  plan: ["Look it up"],
  sql,
  tables: [TABLE],
  chart: null,
  unanswerable: null,
  clarify: null,
});

/** Asks through the real loop with a scripted model, then looks the names up, as the page does. */
async function ask(sql: string) {
  const bodies: string[] = [];
  const run = await askQuestion("a question", context, {
    run: deps.run,
    post: async (body) => {
      bodies.push(body);
      return { ok: true, reply: reply(sql), model: "scripted", tokens: 1, ms: 1, promptVersion: "plan-v1", remaining: 1 };
    },
  });
  run.missing = await offerNames(run, context.tables, deps);
  return { run, bodies };
}

const missing = async (sql: string) => (await ask(sql)).run.missing;
const choose = (run: AgentRun, at = 0, name = run.missing[at].names[0]) => askWithName(run, run.missing[at], name, context, deps);

describe("finding the name the data uses", () => {
  // Each of these is a guess a real model made on a development question.
  it.each([
    [`SELECT avg(try_cast("price" AS DOUBLE)) FROM food WHERE "commodity" ILIKE '%regular milled rice%'`, "commodity", "Rice (regular, milled)"],
    [`SELECT * FROM food WHERE commodity = 'Rice - Regular, milled'`, "commodity", "Rice (regular, milled)"],
    [`SELECT * FROM odd WHERE "region" = 'NCR'`, "region", "National Capital region"],
    [`SELECT * FROM food WHERE LOWER("commodity") LIKE '%milled regular%'`, "commodity", "Rice (regular, milled)"],
    [`SELECT * FROM food AS f WHERE f."pricetype" = 'retail'`, "pricetype", "Retail"],
  ])("%s", async (sql, column, name) => {
    const [hint] = await missing(sql);
    expect(hint).toMatchObject({ column, kind: "close" });
    expect(hint.names[0]).toBe(name);
  });

  it("offers every name when none is close and there are few", async () => {
    const hints = await missing(`SELECT * FROM food WHERE commodity ILIKE '%rice%' AND lower(unit) IN ('pc', 'pcs', 'piece')`);
    expect(hints).toHaveLength(1);
    expect(hints[0]).toMatchObject({ column: "unit", kind: "all", narrowed: true, searched: ["pc", "pcs", "piece"] });
    expect(hints[0].names).toContain("KG");
  });

  it("says so when nothing is close, and offers nothing", async () => {
    const [hint] = await missing(`SELECT * FROM odd WHERE dish = 'zzz' AND cook = 'Smith'`);
    expect(hint).toMatchObject({ kind: "all", narrowed: true, names: ["Flan"] });
    const [none] = await missing(`SELECT * FROM food WHERE market ILIKE '%zzzz%'`);
    expect(none).toMatchObject({ kind: "none", names: [] });
    expect(none.total).toBeGreaterThan(6);
  });

  it("looks only when an answer found nothing, and only at a search that matches no row", async () => {
    ran = [];
    expect(await missing(`SELECT count(*) AS n FROM food WHERE commodity ILIKE '%rice%'`)).toEqual([]);
    expect(ran).toHaveLength(1);
    // Both names are real, and the date is what matches nothing.
    expect(await missing(`SELECT * FROM food WHERE commodity ILIKE '%rice%' AND "date" = DATE '1950-01-01'`)).toEqual([]);
    expect(await missing(`SELECT * FROM food WHERE NOT (commodity = 'zzz') AND commodity <> 'yyy' AND commodity NOT ILIKE '%r%' AND commodity ILIKE '%rice%'`)).toEqual([]);
  });
});

describe("one name written as several words", () => {
  it("is looked for as a whole, and replaced as a whole", async () => {
    const sql = `SELECT count(*) AS n FROM food WHERE commodity ILIKE '%rice%' AND lower(commodity) LIKE '%mild%' AND commodity ILIKE '%regular%' AND pricetype = 'Retail'`;
    const { run } = await ask(sql);
    expect(run.missing).toHaveLength(1);
    expect(run.missing[0]).toMatchObject({ searched: ["rice mild regular"], kind: "close", names: ["Rice (regular, milled)"] });
    const next = await choose(run);
    expect(next.sql).toBe(
      `SELECT count(*) AS n FROM food WHERE commodity ILIKE 'Rice (regular, milled)' AND lower(commodity) LIKE 'rice (regular, milled)' AND commodity ILIKE 'Rice (regular, milled)' AND pricetype = 'Retail'`,
    );
    expect(Number(next.result?.rows[0][0])).toBeGreaterThan(0);
  });

  it("is missing when every word is found, but never in one name", async () => {
    expect((await missing(`SELECT * FROM food WHERE commodity ILIKE '%onion%' AND commodity ILIKE '%milled%'`)).map(({ searched }) => searched)).toEqual([["onion milled"]]);
  });

  it("leaves a wider search of the same words elsewhere as it was", async () => {
    const { run } = await ask(
      `SELECT (SELECT count(*) FROM food WHERE commodity ILIKE '%rice%' AND commodity ILIKE '%mild%' AND commodity ILIKE '%regular%') AS a FROM food WHERE commodity ILIKE '%rice%' LIMIT 1`,
    );
    expect((await choose(run)).sql).toMatch(/FROM food WHERE commodity ILIKE '%rice%' LIMIT 1$/);
  });
});

describe("asking the model for other names", () => {
  /** The empty answer, then what the page does next, with a scripted reply to the second request. */
  async function find(sql: string, answer: NamesResponse | string[][], from?: AgentRun) {
    const bodies: string[] = [];
    const { run } = from ? { run: from } : await ask(sql);
    const seen: AgentRun[] = [];
    const post = async (body: string): Promise<NamesResponse> => {
      bodies.push(body);
      if (!Array.isArray(answer)) return answer;
      return { ok: true, found: answer.map((other_names) => ({ looked_for: "", other_names })), model: "scripted", tokens: 7, ms: 1, promptVersion: "names-v1", remaining: 3 };
    };
    return { run: await findNames(run, context, { ...deps, post }, (next) => seen.push(next)), bodies, seen };
  }
  const nowhere = `SELECT count(*) AS n FROM food WHERE commodity ILIKE '%sibuyas%' AND commodity ILIKE '%pula%'`;

  it("finds the data's name through one the model gives, and says which", async () => {
    const { run, bodies, seen } = await find(nowhere, [["onion, red", "Allium cepa"]]);
    expect(run.missing).toHaveLength(1);
    expect(run.missing[0]).toMatchObject({ kind: "other", names: ["Onions (red)"], via: ["onion, red"], searched: ["sibuyas pula"] });
    expect(seen.map(({ otherNames }) => otherNames?.status)).toEqual([undefined, "asking", "given"]);
    expect(run.tokens).toBe(8);
    expect(run.remaining).toBe(3);

    // The request is in the record, as the exact text sent, and holds what was searched for and nothing found.
    expect(run.sent.map(({ purpose }) => purpose)).toEqual(["plan", "names"]);
    expect(run.sent[1].body).toBe(bodies[0]);
    expect(run.analysis?.sent).toHaveLength(2);
    expect(JSON.parse(bodies[0]).looked_for).toEqual([{ table: "food", column: "commodity", text: ["sibuyas pula"] }]);
    const { outcome } = await deps.run("SELECT DISTINCT commodity FROM food UNION SELECT DISTINCT market FROM food");
    const values = outcome.status === "ok" ? outcome.result.rows.flatMap(([value]) => (value === null ? [] : [String(value)])) : [];
    expect(values.length).toBeGreaterThan(50);
    expect(values.filter((value) => bodies[0].includes(value))).toEqual([]);
  });

  it("does not ask when a name is close, or when the whole column is shown", async () => {
    for (const sql of [
      `SELECT count(*) AS n FROM food WHERE commodity ILIKE '%regular milled rice%'`,
      `SELECT count(*) AS n FROM food WHERE unit = 'piece'`,
      `SELECT count(*) AS n FROM food WHERE commodity ILIKE '%rice%'`,
    ]) {
      expect((await find(sql, [["Rice"]])).bodies).toEqual([]);
    }
  });

  it("offers nothing for a wider or partial name", async () => {
    const { run } = await find(nowhere, [["white bulb onion", "vegetable rice", ""]]);
    expect(run.missing[0]).toMatchObject({ kind: "none", names: [], via: [] });
  });

  it("never sends SQL that holds a chosen name, and still uses what it was told", async () => {
    const sql = `SELECT count(*) AS n FROM food WHERE commodity ILIKE '%sibuyas%' AND pricetype = 'tingi'`;
    const { run } = await find(sql, [["onions"]]);
    expect(run.missing.map(({ kind, column }) => [column, kind])).toEqual([["commodity", "other"], ["pricetype", "all"]]);
    const first = await choose(run, 1, "Retail");
    const next = await find("", [["Rice"]], first);
    expect(next.bodies).toEqual([]);
    expect(next.run.sent).toEqual([]);
    expect(next.run.missing[0]).toMatchObject({ kind: "other", via: ["onions"] });
    const last = await choose(next.run);
    expect(Number(last.result?.rows[0][0])).toBeGreaterThan(0);
  });

  it("keeps the answer when the request is refused, and says why", async () => {
    const { run } = await find(nowhere, { ok: false, error: "Daily limit reached." });
    expect(run.status).toBe("answered");
    expect(run.otherNames).toMatchObject({ status: "failed", error: "Daily limit reached." });
    expect(run.missing[0].kind).toBe("none");
    expect(run.sent).toHaveLength(2);
  });
});

describe("choosing a name", () => {
  it("runs the same SQL with the name in it, and keeps the empty answer as it was", async () => {
    const sql = `SELECT count(*) AS n FROM food WHERE "commodity" ILIKE '%regular milled rice%' -- 'regular milled rice'`;
    const { run, bodies } = await ask(sql);
    expect(run.result?.rows).toEqual([[0]]);
    const before = JSON.stringify(run);
    const next = await choose(run);

    expect(next.sql).toBe(sql.replace("'%regular milled rice%'", "'Rice (regular, milled)'"));
    expect(Number(next.result?.rows[0][0])).toBeGreaterThan(0);
    expect(next.id).not.toBe(run.id);
    expect(JSON.stringify(run)).toBe(before);
    expect(next.picked).toEqual([{ column: "commodity", searched: ["regular milled rice"], name: "Rice (regular, milled)" }]);
    expect(next.steps[0].detail).toContain("“Rice (regular, milled)” in place of “regular milled rice”");
    expect(next.analysis).toMatchObject({ editedByUser: true, plan: ["Look it up"] });
    expect(run.analysis?.editedByUser).toBe(false);

    // One request, made before any name was looked up. Nothing was sent for the choice.
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).not.toContain("Rice (regular, milled)");
    expect(next.sent).toEqual([]);
    expect(next.model).toBeNull();
  });

  it("changes every place the same search appears, and the whole of a list", async () => {
    const twice = await ask(
      `WITH a AS (SELECT avg(try_cast(price AS DOUBLE)) AS p FROM food WHERE lower(commodity) LIKE '%milled regular%' AND "pricetype" = 'Retail'), ` +
        `b AS (SELECT avg(try_cast(price AS DOUBLE)) AS p FROM food WHERE lower(commodity) LIKE '%milled regular%') SELECT b.p - a.p AS change, b.p FROM a, b`,
    );
    const next = await choose(twice.run);
    expect(next.sql?.match(/LIKE 'rice \(regular, milled\)'/g)).toHaveLength(2);
    expect(next.result?.rows[0][1]).not.toBeNull();

    const listed = await ask(`SELECT count(*) AS n FROM food WHERE unit IN ('pc', 'pcs')`);
    const picked = await choose(listed.run, 0, "KG");
    expect(picked.sql).toBe(`SELECT count(*) AS n FROM food WHERE unit IN ('KG')`);
    expect(Number(picked.result?.rows[0][0])).toBeGreaterThan(0);
  });

  it("offers the second wrong name after the first is chosen", async () => {
    const { run } = await ask(`SELECT count(*) AS n FROM food WHERE commodity = 'regular milled rice' AND pricetype = 'retail'`);
    expect(run.missing.map(({ column }) => column)).toEqual(["commodity", "pricetype"]);
    const first = await choose(run);
    first.missing = await offerNames(first, context.tables, deps);
    expect(first.missing.map(({ column }) => column)).toEqual(["pricetype"]);
    const second = await choose(first);
    expect(Number(second.result?.rows[0][0])).toBeGreaterThan(0);
    expect(second.picked.map(({ name }) => name)).toEqual(["Rice (regular, milled)", "Retail"]);
  });

  it("handles accents, quotes and wildcards in names", async () => {
    const { run } = await ask(`SELECT 'é ü' AS note, n FROM odd WHERE dish = 'creme brulee'`);
    const dish = await choose(run);
    expect(dish.sql).toBe(`SELECT 'é ü' AS note, n FROM odd WHERE dish = 'Crème brûlée'`);
    expect(dish.result?.rows).toEqual([["é ü", 1]]);

    const cook = await ask(`SELECT n FROM odd WHERE cook = 'OBrien'`);
    expect((await choose(cook.run)).result?.rows).toEqual([[1]]);

    // Under LIKE this name would match other text too, so it is offered only where it is matched whole.
    expect((await missing(`SELECT n FROM odd WHERE drink ILIKE '%juices%'`))[0].names).not.toContain("100% juice");
    expect((await missing(`SELECT n FROM odd WHERE drink = 'juice'`))[0].names).toContain("100% juice");
  });

  it("cannot be used to run anything but a name", async () => {
    const { run } = await ask(`SELECT n FROM odd WHERE cook = 'nobody'`);
    const attack = await choose(run, 0, "x' OR 1=1; DROP TABLE odd; --");
    expect(attack.sql).toBe(`SELECT n FROM odd WHERE cook = 'x'' OR 1=1; DROP TABLE odd; --'`);
    expect(attack.result?.rows).toEqual([]);
  });
});

describe("the parts", () => {
  it("reads nothing from SQL the guard refuses", async () => {
    expect(await deps.parse("DROP TABLE food")).toBeNull();
    expect(readNameSearches(null, "DROP TABLE food", context.tables)).toEqual([]);
  });

  it("ranks by words, initials and spelling, and offers nothing far away", () => {
    const names = ["Onions (white)", "Onions (red)", "Eggplants", "Tomatoes"];
    expect(closest(["red onion"], names)).toEqual(["Onions (red)"]);
    expect(closest(["onion"], names)).toEqual(["Onions (white)", "Onions (red)"]);
    expect(closest(["tomatos"], names)).toEqual(["Tomatoes"]);
    expect(closest(["egg"], names)).toEqual([]);
    expect(closest(["Region 3"], ["Region 2", "Region 3"])[0]).toBe("Region 3");
    expect(closest(["National Capital Region"], ["NCR", "CAR"])).toEqual(["NCR"]);
    // One common word of two is not close, unless it is the whole name.
    expect(closest(["Northern Region"], ["Region 4", "Region V"])).toEqual([]);
    expect(closest(["Region XIII"], ["Region XII", "Region XI", "Region XIV"])).toEqual([]);
    expect(closest(["Quezon Province"], ["Quezon", "Province of Rizal"])).toEqual(["Quezon"]);
  });

  it("reads Roman numerals and digits as the same number", () => {
    const regions = ["Region I", "Region II", "Region III", "Region IV-A", "Region IV-B", "Region V", "Region VI", "Region VII", "Region VIII", "Region IX", "Region X", "Region XI", "Region XII", "Region XIII"];
    const digits = ["1", "2", "3", "4A", "4-B", "5", "6", "7", "8", "9", "10", "11", "12", "13"];
    regions.forEach((region, at) => expect(closest([`region ${digits[at]}`], regions)).toEqual([region]));
    expect(closest(["Region XIV"], ["Region 14", "Region 13"])).toEqual(["Region 14"]);
    expect(closest(["Region 4"], regions)).toEqual(["Region IV-A", "Region IV-B"]);
    expect(closest(["750ml"], ["KG", "750 ML"])).toEqual(["750 ML"]);
    expect(closest(["Region 20"], regions)).toEqual([]);
  });

  it("matches a name the model gave only when all of it is there", () => {
    expect(knownAs(["Region 6", "Region IV"], ["Region IV", "Region V", "Region"])).toEqual({ names: ["Region IV"], via: ["Region IV"] });
    expect(knownAs(["red onion", "onion"], ["Onions (white)", "Onions (red)"])).toEqual({ names: ["Onions (red)", "Onions (white)"], via: ["red onion", "onion"] });
    expect(knownAs(["Region XIII"], ["Region XII", "Region XIII"]).names).toEqual(["Region XIII"]);
    expect(knownAs(["fresh fish"], ["Fish (salted)"])).toEqual({ names: [], via: [] });
    expect(knownAs([], ["Fish"])).toEqual({ names: [], via: [] });
  });

  it("knows an answer that found nothing", () => {
    const columns = [{ name: "a", type: "Utf8" }, { name: "b", type: "Int32" }];
    const found = (rows: (string | number | null)[][]) => foundNothing({ columns, rows });
    expect(found([])).toBe(true);
    expect(found([["x", null]])).toBe(true);
    expect(found([["x", 0]])).toBe(true);
    expect(found([["x", null], ["y", null]])).toBe(true);
    expect(found([["x", 0], ["y", 2]])).toBe(false);
  });

  it("writes a list of names for a person", () => {
    expect([["a"], ["a", "b"], ["a", "b, c", "d"]].map((texts) => quoted(texts))).toEqual(["“a”", "“a” or “b”", "“a”, “b, c” or “d”"]);
    expect(withName("SELECT 'a'", { places: [{ start: 7, end: 10, wraps: ["upper"] }] }, "it's")).toBe("SELECT 'IT''S'");
  });
});
