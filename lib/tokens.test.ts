import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { compile } from "tailwindcss";
import { describe, expect, it } from "vitest";
import { chart, color, type } from "./tokens";

const ROOT = process.cwd();

async function buildUtilities(candidates: string[]) {
  const entry = path.join(ROOT, "app/globals.css");
  const compiler = await compile(await readFile(entry, "utf8"), {
    base: path.dirname(entry),
    loadStylesheet: async (id, base) => {
      const file =
        id === "tailwindcss"
          ? path.join(ROOT, "node_modules/tailwindcss/index.css")
          : path.resolve(base, id);
      return {
        path: file,
        base: path.dirname(file),
        content: await readFile(file, "utf8"),
      };
    },
  });
  return compiler.build(candidates);
}

function ruleFor(css: string, className: string) {
  const start = css.indexOf(`.${className} {`);
  return start === -1 ? null : css.slice(start, css.indexOf("}", start) + 1);
}

describe("generated token files", () => {
  it("match design/tokens.json", () => {
    const shell = process.platform === "win32" ? "powershell" : "pwsh";
    const run = spawnSync(
      shell,
      [
        "-NoProfile",
        "-ExecutionPolicy",
        "Bypass",
        "-File",
        "scripts/tokens.ps1",
        "-Check",
      ],
      { cwd: ROOT, encoding: "utf8" },
    );
    expect(run.stderr).toBe("");
    expect(run.status).toBe(0);
  }, 60_000);

  it("give both themes the same colour names", () => {
    expect(Object.keys(color.dark)).toEqual(Object.keys(color.light));
  });

  it("keep the chart palette to four slots", () => {
    expect(chart.light.slots).toHaveLength(4);
    expect(chart.dark.slots).toHaveLength(4);
  });

  it("export every type style with a px size", () => {
    expect(type["mono-code"].fontSize).toBe(13);
    expect(type["mono-eyebrow"].letterSpacing).toBe("0.08em");
  });
});

describe("Tailwind utilities", () => {
  it.each([
    ["bg-surface", "var(--surface)"],
    ["text-ink-muted", "var(--ink-muted)"],
    ["border-rule", "var(--rule)"],
    ["p-16", "var(--space-16)"],
    ["gap-32", "var(--space-32)"],
    ["w-sidebar-width", "var(--sidebar-width)"],
    ["max-w-measure-prose", "var(--measure-prose)"],
    ["min-h-target-min", "var(--target-min)"],
    ["rounded-card", "var(--radius-card)"],
    ["shadow-card", "var(--elevation-card)"],
    ["font-display", "var(--font-display)"],
    ["type-body", "var(--font-ui)"],
  ])("%s uses its token", async (className, value) => {
    const css = await buildUtilities([className]);
    expect(ruleFor(css, className)).toContain(value);
  }, 30_000);

  it("keeps zero available for resets", async () => {
    expect(ruleFor(await buildUtilities(["m-0"]), "m-0")).toContain("margin: 0");
  }, 30_000);

  it("sets the whole type style from one class", async () => {
    const rule = ruleFor(await buildUtilities(["type-mono-eyebrow"]), "type-mono-eyebrow");
    expect(rule).toContain("font-family: var(--font-mono)");
    expect(rule).toContain("font-size: 12px");
    expect(rule).toContain("line-height: 16px");
    expect(rule).toContain("letter-spacing: 0.08em");
  }, 30_000);

  it.each([
    "bg-red-500",
    "text-zinc-600",
    "bg-white",
    "p-5",
    "gap-7",
    "rounded-xl",
    "shadow-lg",
    "font-sans",
    "text-lg",
    "md:flex",
  ])("does not generate off-system %s", async (className) => {
    const css = await buildUtilities([className]);
    expect(css).not.toContain(`.${className.replace(":", "\\:")}`);
  }, 30_000);

  it("offers only the gutter breakpoint", async () => {
    const css = await buildUtilities(["gutter:flex"]);
    expect(css).toContain("width >= 768px");
  }, 30_000);

  it("collapses motion under reduced motion", async () => {
    const css = await buildUtilities([]);
    const block = css.slice(css.indexOf("prefers-reduced-motion"));
    expect(block).toContain("--motion-fast: 0ms");
    expect(block).toContain("--motion-draw: 0ms");
  }, 30_000);
});
