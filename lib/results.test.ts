import { describe, expect, it } from "vitest";
import { RedTeam } from "./redteam";
import { loadRedTeam, parseResults } from "./server/results";
import { Config, isClear, isStale, lastScheduledRun, nextScheduledRun, percent, plusMinus, points } from "./results";

const at = (iso: string) => new Date(iso);

describe("the weekly schedule", () => {
  it("finds the next Monday at 03:00 UTC", () => {
    expect(nextScheduledRun(at("2026-11-22T12:00:00Z")).toISOString()).toBe("2026-11-23T03:00:00.000Z");
    expect(nextScheduledRun(at("2026-11-23T02:59:00Z")).toISOString()).toBe("2026-11-23T03:00:00.000Z");
    expect(nextScheduledRun(at("2026-11-23T03:00:00Z")).toISOString()).toBe("2026-11-30T03:00:00.000Z");
    expect(lastScheduledRun(at("2026-11-25T00:00:00Z")).toISOString()).toBe("2026-11-23T03:00:00.000Z");
  });

  it("calls a run stale once a scheduled run has passed it by more than a day", () => {
    const run = at("2026-11-16T03:40:00Z");
    expect(isStale(run, at("2026-11-22T12:00:00Z"))).toBe(false);
    expect(isStale(run, at("2026-11-23T20:00:00Z"))).toBe(false); // the PR may not be merged yet
    expect(isStale(run, at("2026-11-24T04:00:00Z"))).toBe(true);
    expect(isStale(at("2026-11-23T03:40:00Z"), at("2026-11-24T04:00:00Z"))).toBe(false);
  });
});

describe("figures", () => {
  it("formats without inventing precision", () => {
    expect(percent(0.75)).toBe("75%");
    expect(percent(0.7083)).toBe("70.8%");
    expect(percent(null)).toBe("—");
    expect(plusMinus([0.5, 0.875])).toBe("±18.8");
    expect(points(0.5)).toBe("+50.0");
    expect(points(-0.125)).toBe("−12.5");
  });
});

describe("experiments", () => {
  it("calls a difference clear only when its range and the exact test agree", () => {
    expect(isClear({ ci: [0.04, 0.3], p: 0.03 })).toBe(true);
    expect(isClear({ ci: [-0.3, -0.04], p: 0.03 })).toBe(true);
    expect(isClear({ ci: [-0.3, -0.04], p: 0.125 })).toBe(false); // four lost, none gained
    expect(isClear({ ci: [-0.1, 0.2], p: 0.6 })).toBe(false);
    expect(isClear({ ci: null, p: 1 })).toBe(false);
  });

  it("needs the questions that changed, not only the average", () => {
    const row = { variable: "Model", setting: "other", run_id: "r", n: 2, passed: 1, point: 0.5, effect: 0, ci: [-1, 1], p: 1, gained: ["a"], lost: ["b"] };
    expect(Config.safeParse(row).success).toBe(true);
    expect(Config.safeParse({ ...row, lost: undefined }).success).toBe(false);
  });
});

describe("reading results.json", () => {
  it("reports a missing file rather than a figure", () => {
    expect(parseResults(null)).toEqual({ status: "missing" });
  });

  it("refuses a file that does not match the contract", () => {
    expect(parseResults(JSON.stringify({ schema: 1, accuracy: { point: 0.99 } }))).toEqual({ status: "invalid" });
    expect(parseResults("not json")).toEqual({ status: "invalid" });
  });
});

describe("the red-team run", () => {
  it("is in the shape the page renders, and its totals are the sum of its attacks", async () => {
    const run = await loadRedTeam();
    if (!run) throw new Error("public/redteam.json is missing or malformed");
    const passed = (attacks: RedTeam["attacks"]) => ({ n: attacks.length, passed: attacks.filter((attack) => attack.pass).length });
    expect(run.stopped).toEqual(passed(run.attacks));
    for (const { kind, ...count } of run.by_kind) expect(count).toEqual(passed(run.attacks.filter((attack) => attack.kind === kind)));
    // An attack nothing stopped can never be recorded as a pass.
    expect(run.attacks.filter((attack) => attack.pass && attack.stopped_by === "nothing")).toEqual([]);
  });

  it("refuses a file with a figure missing rather than showing a blank", () => {
    expect(RedTeam.safeParse({ schema: 1, stopped: { n: 30 } }).success).toBe(false);
  });
});
