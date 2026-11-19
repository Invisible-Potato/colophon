import { describe, expect, it } from "vitest";
import type { CleaningRecipe, Fix } from "../types";
import { hashFile, parseRecipe, replayRecipe } from "./recipe";

const fix = (id: string, state: Fix["state"] = "undone"): Fix => ({
  id,
  column: "unit",
  defect: "case-variants",
  evidence: "KG 3 · kg 1",
  affected: 1,
  state,
  sql: 'upper(trim("unit"))',
});

const recipe = (fixes: Fix[]): CleaningRecipe => ({
  id: "r1",
  datasetHash: "0123456789abcdef",
  fixes,
  at: "2026-11-19T00:00:00.000Z",
});

describe("recipes", () => {
  it("binds to the bytes, not the name", async () => {
    const first = await hashFile(new File(["a,b\n1,2\n"], "one.csv"));
    expect(first).toMatch(/^[0-9a-f]{16}$/);
    expect(await hashFile(new File(["a,b\n1,2\n"], "renamed.csv"))).toBe(first);
    expect(await hashFile(new File(["a,b\n1,3\n"], "one.csv"))).not.toBe(first);
  });

  it("takes states from the recipe and leaves new checks open", () => {
    const result = replayRecipe([fix("a"), fix("b"), fix("c")], recipe([fix("a", "applied"), fix("b", "left")]));
    expect(result.fixes.map(({ state }) => state)).toEqual(["applied", "left", "undone"]);
    expect(result.replayed).toBe(1);
  });

  it("never takes SQL or other details from the recipe", () => {
    const tampered = { ...fix("a", "applied"), sql: "1); DROP TABLE prices_raw; --", column: "other", affected: 99 };
    const [result] = replayRecipe([fix("a")], recipe([tampered])).fixes;
    expect(result).toEqual({ ...fix("a"), state: "applied" });
  });

  it("counts applied fixes that no longer match", () => {
    expect(replayRecipe([fix("a")], recipe([fix("gone", "applied")])).notReplayed).toBe(1);
  });

  it("rejects a malformed stored recipe", () => {
    expect(parseRecipe(recipe([fix("a")]))).not.toBeNull();
    expect(parseRecipe({ ...recipe([fix("a")]), datasetHash: "../x" })).toBeNull();
    expect(parseRecipe({ ...recipe([]), fixes: [{ id: "a", defect: "drop-table" }] })).toBeNull();
    expect(parseRecipe("not a recipe")).toBeNull();
  });
});
