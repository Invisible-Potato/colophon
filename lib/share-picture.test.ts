import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { sharePictureText } from "./share-picture";
import { Results } from "./results";

const results = Results.parse(JSON.parse(readFileSync("public/results.json", "utf8")));

describe("the picture beside a shared link", () => {
  it("shows the published score. If this fails, run: npm run build, then node scripts/share-picture.mjs", () => {
    expect(readFileSync("app/opengraph-image.alt.txt", "utf8")).toBe(sharePictureText(results).alt);
  });

  it("is a PNG of the size the large preview needs", () => {
    const png = readFileSync("app/opengraph-image.png");
    expect(png.subarray(1, 4).toString()).toBe("PNG");
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
  });

  it("always gives the interval with the score", () => {
    const accuracy = { n: 40, passed: 31, point: 0.775, ci: [0.65, 0.9] as [number, number] };
    expect(sharePictureText({ complete: true, split: "test", accuracy })).toMatchObject({
      score: "31 of 40 test questions right",
      range: "78%, 95% interval 65 to 90%",
    });
  });

  it("refuses to draw an unfinished run or the practice questions", () => {
    expect(() => sharePictureText({ ...results, complete: false })).toThrow(/complete held-out run/);
    expect(() => sharePictureText({ ...results, split: "dev" })).toThrow(/complete held-out run/);
  });
});
