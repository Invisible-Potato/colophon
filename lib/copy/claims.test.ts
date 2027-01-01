import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// CLAUDE.md rule 6. Interface copy also lives in lib/, so that is checked too.
const ROOTS = ["app", "components", "lib"];

const BANNED = [
  { re: /fully private|completely private|entirely private/i, why: "The question and column names are sent." },
  { re: /nothing (?:ever )?leaves (?:this|your) (?:device|browser)/i, why: "The question and column names do." },
  { re: /no data is (?:ever )?(?:sent|uploaded|transmitted)/i, why: "Column names are data." },
  { re: /your data (?:never|does not) touch(?:es)? (?:a|our) server/i, why: "The question passes through /api/ask." },
  { re: /100% (?:local|private|on-device)/i, why: "Asking a question is not." },
  { re: /end-to-end encrypted/i, why: "Nothing here is." },
  { re: /(?:files|rows|data) stays? on (?:this|your) device/i, why: "Use the approved claim: files you open are read on this device." },
];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(file);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [file] : [];
  });
}

const files = ROOTS.flatMap(sourceFiles);

describe("interface copy", () => {
  it("finds the source files", () => {
    expect(files.some((file) => file.endsWith(path.join("app", "page.tsx")))).toBe(true);
  });

  it.each(BANNED.map((rule) => [rule.re.source, rule] as const))("never says %s", (_name, rule) => {
    const hits = files.filter((file) => rule.re.test(readFileSync(file, "utf8")));
    expect(hits, rule.why).toEqual([]);
  });

  it("asks for the plain form of any sign a browser may draw as an emoji", () => {
    const bare = /(?![\d#*©®™])\p{Emoji}(?!\uFE0E|\\uFE0E)/u;
    const hits = files.filter((file) => bare.test(readFileSync(file, "utf8")));
    expect(hits, "Use statusGlyph, or put \\uFE0E after the sign.").toEqual([]);
  });

  it("uses no circled numerals", () => {
    const hits = files.filter((file) => /[①-⑳]/.test(readFileSync(file, "utf8")));
    expect(hits).toEqual([]);
  });
});
