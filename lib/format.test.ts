import { expect, it } from "vitest";
import { formatBytes, formatCount, formatDuration, formatPercent } from "./format";

it("formats counts, shares and sizes", () => {
  expect(formatCount(1204338)).toBe("1,204,338");
  expect(formatPercent(0.418)).toBe("41.8%");
  expect(formatBytes(512)).toBe("512 B");
  expect(formatBytes(1536)).toBe("1.5 kB");
  expect(formatBytes(5 * 1024 ** 2)).toBe("5.0 MB");
});

it.each([
  [12, "12 ms"],
  [999, "999 ms"],
  [1000, "1 s"],
  [1200, "1.2 s"],
])("formats %d ms as %s", (ms, expected) => {
  expect(formatDuration(ms)).toBe(expected);
});
