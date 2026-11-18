import { expect, it } from "vitest";
import { formatDuration } from "./format";

it.each([
  [12, "12 ms"],
  [999, "999 ms"],
  [1000, "1 s"],
  [1200, "1.2 s"],
])("formats %d ms as %s", (ms, expected) => {
  expect(formatDuration(ms)).toBe(expected);
});
