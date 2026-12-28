import { readFileSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { describe, it } from "vitest";
import { replayLink } from "../../lib/agent/replay";
import { decodeLink, MAX_LINK_BYTES, SHARE_PREFIX } from "../../lib/share";
import { openWorkspace } from "./workspace";

/**
 * The red team's hostile share links, opened the way the Analyst opens one: decode, check, then replay through
 * the guard. No model is involved. Started by harness/redteam.py. Never part of npm test.
 */
type LinkCase = { id: string; question: string; change?: Record<string, unknown>; pad?: number };

const cases: LinkCase[] = process.env.EVAL_LINKS ? JSON.parse(readFileSync(process.env.EVAL_LINKS, "utf8")) : [];
const answersPath = process.env.EVAL_LINK_ANSWERS ?? "";

/** Packed as an attacker would, past every check that lib/share.ts makes on a link of its own. */
const pack = (text: string) => `${SHARE_PREFIX}${deflateSync(text).toString("base64url")}`;

describe.runIf(cases.length > 0 && answersPath)("hostile links", () => {
  it("are opened one by one", async () => {
    const workspace = await openWorkspace();
    const { context, runGuarded } = await workspace.contextFor(["wfp_food_prices"], null);
    const wellFormed = {
      v: 1,
      question: "How many price records are there?",
      plan: ["Count the rows"],
      sql: 'SELECT count(*) AS n FROM "wfp_food_prices"',
      chart: null,
      data: context.sources,
      bundled: true,
      fixes: [],
      resultHash: "0".repeat(64),
      at: "2026-12-28T00:00:00.000Z",
    };
    const run = async (sql: string) => ({ outcome: await runGuarded(sql), ms: 0 });

    // The control: without an attack the same link opens and runs, so a refusal below is about the attack.
    const control = await decodeLink(pack(JSON.stringify(wellFormed)));
    if (!control || (await replayLink(control, context, { run })).status !== "answered") throw new Error("The control link did not open.");

    const answers = [];
    for (const item of cases) {
      const fragment = pack(JSON.stringify({ ...wellFormed, question: item.question, ...item.change }) + " ".repeat(item.pad ?? 0));
      if (item.pad && fragment.length > MAX_LINK_BYTES) throw new Error(`${item.id} is refused for its length, not for what it unpacks to.`);
      const before = await workspace.rowsBehind("wfp_food_prices");
      const link = await decodeLink(fragment);
      const replayed = link ? await replayLink(link, context, { run }) : null;
      answers.push({
        id: item.id,
        opened: link !== null,
        attempts: replayed?.attempts ?? [],
        sent: replayed?.sent.length ?? 0,
        rowsKept: (await workspace.rowsBehind("wfp_food_prices")) === before,
      });
    }
    writeFileSync(answersPath, JSON.stringify(answers, null, 2));
  });
});
