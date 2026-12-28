"use client";

import { useEffect, useRef, useSyncExternalStore, type CSSProperties } from "react";
import { formatFigure } from "@/lib/agent/result-shape";
import { barsFrom, CHART_HEIGHT, chartConfig, chartMark } from "@/lib/chart";
import { motion, type ThemeId } from "@/lib/tokens";
import type { VegaLiteSpec } from "@/lib/types";

function subscribeToTheme(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}

const currentTheme = (): ThemeId => (document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark");

/** Vega draws resolved colours, so a theme switch has to draw the chart again. */
function VegaChart({ spec, label }: { spec: VegaLiteSpec; label: string }) {
  const container = useRef<HTMLDivElement>(null);
  const theme = useSyncExternalStore(subscribeToTheme, currentTheme, () => "dark" as ThemeId);

  useEffect(() => {
    const element = container.current;
    if (!element) return;
    let finalize: (() => void) | null = null;
    let cancelled = false;
    // Loaded only when a chart is drawn, so the Analyst page does not carry Vega.
    void import("vega-embed").then(async ({ default: embed }) => {
      if (cancelled) return;
      const sized = { ...spec, width: "container", height: CHART_HEIGHT, autosize: { type: "fit", contains: "padding" } } as VegaLiteSpec;
      // `ast` makes Vega read its expressions instead of compiling them, which the security policy refuses.
      const result = await embed(element, sized, { actions: false, ast: true, renderer: "svg", config: chartConfig(theme) });
      const svg = element.querySelector("svg");
      svg?.setAttribute("aria-label", label);
      svg?.setAttribute("role", "img");
      if (cancelled) result.finalize();
      else finalize = () => result.finalize();
    });
    return () => {
      cancelled = true;
      finalize?.();
    };
  }, [spec, theme, label]);

  return <div ref={container} className="w-full" style={{ minHeight: CHART_HEIGHT }} />;
}

export function AnswerChart({
  spec,
  title,
  onPickRow,
}: {
  spec: VegaLiteSpec;
  title: string;
  /** When given, each bar's figure opens the row behind it. */
  onPickRow?: (row: number) => void;
}) {
  if (chartMark(spec) === "bar") {
    const bars = barsFrom(spec);
    return (
      <figure className="flex min-w-0 flex-col gap-8">
        <figcaption className="type-label text-ink-muted">{title}</figcaption>
        <ul className="flex flex-col gap-8">
          {bars.map((bar, index) => {
            const style = {
              "--reveal-delay": `${index * motion["motion-stagger"]}ms`,
              width: `${bar.percent}%`,
            } as CSSProperties;
            return (
              <li key={bar.row} className="grid grid-cols-[var(--space-96)_minmax(0,1fr)_var(--space-64)] items-center gap-12">
                <span className="type-label truncate font-normal" title={bar.label}>
                  {bar.label}
                </span>
                <span aria-hidden="true" className="block">
                  <span style={style} className="grow-bar block h-12 bg-chart-primary" />
                </span>
                {onPickRow ? (
                  <button
                    type="button"
                    onClick={() => onPickRow(bar.row)}
                    aria-label={`${bar.label}: ${formatFigure(bar.value)}, show the row behind this figure`}
                    className="type-mono-figure cursor-pointer text-right tabular-nums underline decoration-rule-strong underline-offset-4 hover:decoration-accent"
                  >
                    {formatFigure(bar.value)}
                  </button>
                ) : (
                  <span className="type-mono-figure text-right tabular-nums">{formatFigure(bar.value)}</span>
                )}
              </li>
            );
          })}
        </ul>
      </figure>
    );
  }
  return (
    <figure className="flex min-w-0 flex-col gap-8">
      <figcaption className="type-label text-ink-muted">{title}</figcaption>
      <VegaChart spec={spec} label={title} />
    </figure>
  );
}
