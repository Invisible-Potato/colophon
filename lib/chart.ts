import { asNumber, calendarPart, columnKind } from "./agent/result-shape";
import type { PlanReply } from "./agent/schema";
import { chart as palette, color, font, type ThemeId } from "./tokens";
import type { ResultTable, VegaLiteSpec } from "./types";

/** In pixels. A chart's box keeps this height while it loads, so nothing below it moves when it is drawn. */
export const CHART_HEIGHT = 220;

/** Rule 7: four categorical slots. A fifth series folds into Other, never a new hue. */
export const MAX_SERIES = 4;
export const MAX_BARS = 30;
export const OTHER = "Other";

type Datum = Record<string, string | number | null>;

/**
 * Keeps the largest series and folds the rest into one "Other" series, which is the mean of
 * the folded values at each x. The label says how many it stands for.
 */
export function foldSeries(rows: readonly Datum[], x: string, y: string, series: string): Datum[] {
  const totals = new Map<string, number>();
  for (const row of rows) {
    const name = String(row[series] ?? "");
    totals.set(name, (totals.get(name) ?? 0) + Math.abs(asNumber(row[y]) ?? 0));
  }
  if (totals.size <= MAX_SERIES) return [...rows];

  const kept = new Set([...totals.entries()].sort((a, b) => b[1] - a[1]).slice(0, MAX_SERIES - 1).map(([name]) => name));
  const folded = totals.size - kept.size;
  const label = `${OTHER} (mean of ${folded})`;
  const groups = new Map<string, number[]>();
  const output: Datum[] = [];
  for (const row of rows) {
    if (kept.has(String(row[series] ?? ""))) {
      output.push(row);
      continue;
    }
    const at = String(row[x]);
    const value = asNumber(row[y]);
    if (value !== null) groups.set(at, [...(groups.get(at) ?? []), value]);
  }
  for (const [at, values] of groups) {
    output.push({ [x]: at, [y]: values.reduce((sum, value) => sum + value, 0) / values.length, [series]: label });
  }
  return output;
}

/**
 * Turns the model's suggestion into a Vega-Lite spec, or null when the result cannot carry it.
 * The spec holds no colours: the theme is applied when it is drawn, so it can follow a switch.
 */
export function buildChartSpec(suggestion: PlanReply["chart"], result: ResultTable, title: string): VegaLiteSpec | null {
  if (!suggestion || result.rows.length < 2) return null;
  const index = (name: string) => result.columns.findIndex((column) => column.name === name);
  const xi = index(suggestion.x);
  const yi = index(suggestion.y);
  if (xi < 0 || yi < 0 || columnKind(result.columns[yi].type) !== "number") return null;
  if (suggestion.mark === "bar" && result.rows.length > MAX_BARS) return null;

  const x = suggestion.x;
  const y = suggestion.y;
  const xKind = columnKind(result.columns[xi].type);
  // Years are labelled 2026, not 2,026, with no half years between them.
  const xAxis = calendarPart(result, xi) ? { axis: { format: "d", tickMinStep: 1 } } : {};
  const seriesIndex = result.columns.findIndex(
    ({ type }, at) => at !== xi && at !== yi && columnKind(type) === "text",
  );
  const series = suggestion.mark !== "bar" && seriesIndex >= 0 ? result.columns[seriesIndex].name : null;

  let values: Datum[] = result.rows.map((row) => {
    const datum: Datum = { [x]: row[xi] as string | number | null, [y]: asNumber(row[yi]) };
    if (series) datum[series] = row[seriesIndex] as string | null;
    return datum;
  });
  if (series) values = foldSeries(values, x, y, series);

  return {
    $schema: "https://vega.github.io/schema/vega-lite/v6.json",
    description: `${title}: ${suggestion.rationale}`,
    data: { values },
    mark: suggestion.mark === "line" ? { type: "line", point: true } : { type: suggestion.mark },
    encoding: {
      x: { field: x, type: xKind === "date" ? "temporal" : xKind === "number" ? "quantitative" : "nominal", ...xAxis },
      y: { field: y, type: "quantitative" },
      ...(series ? { color: { field: series, type: "nominal" } } : {}),
    },
  } as VegaLiteSpec;
}

/** Colours and type from the tokens, for one theme. Vega draws resolved values, not CSS variables. */
export function chartConfig(theme: ThemeId) {
  const ink = color[theme];
  const axis = {
    labelColor: ink["ink-muted"],
    titleColor: ink["ink-muted"],
    domainColor: ink["rule-strong"],
    tickColor: ink["rule-strong"],
    gridColor: ink.rule,
    labelFont: font.mono,
    titleFont: font.ui,
  };
  return {
    background: "transparent",
    font: font.ui,
    view: { stroke: "transparent" },
    mark: { color: palette[theme].primary },
    range: { category: [...palette[theme].slots] },
    axis,
    legend: { labelColor: ink["ink-muted"], titleColor: ink["ink-muted"], labelFont: font.ui },
  };
}

/** Bars, for the board's own bar list, from a bar spec's data. */
export function barsFrom(spec: VegaLiteSpec) {
  const encoding = (spec as { encoding?: { x?: { field?: string }; y?: { field?: string } } }).encoding;
  const values = ((spec as { data?: { values?: Datum[] } }).data?.values ?? []) as Datum[];
  const x = encoding?.x?.field ?? "";
  const y = encoding?.y?.field ?? "";
  const largest = Math.max(...values.map((row) => Math.abs(asNumber(row[y]) ?? 0)), 0);
  return values.map((row, index) => ({
    row: index,
    label: row[x] === null || row[x] === undefined || row[x] === "" ? "(empty)" : String(row[x]),
    value: asNumber(row[y]),
    percent: largest === 0 ? 0 : Math.round((Math.abs(asNumber(row[y]) ?? 0) / largest) * 100),
  }));
}

export const chartMark = (spec: VegaLiteSpec | null) => {
  const mark = (spec as { mark?: { type?: string } | string } | null)?.mark;
  return typeof mark === "string" ? mark : (mark?.type ?? null);
};
