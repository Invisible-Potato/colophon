import type { CSSProperties } from "react";
import type { TimelineStep } from "@/lib/agent/run";
import { formatDuration } from "@/lib/format";
import { statusGlyph } from "@/lib/status";

export type { TimelineStep };

/** Said, not only drawn: a glyph alone tells a screen reader nothing (CLAUDE.md rule 9). */
const spoken = { good: "Passed: ", warning: "To note: ", serious: "Problem: ", critical: "Failed: " } as const;

const glyphColor = {
  good: "text-good",
  warning: "text-warning",
  serious: "text-serious",
  critical: "text-critical",
} as const;

function StepRow({ step }: { step: TimelineStep }) {
  const style = { "--reveal-delay": `${step.delayMs ?? 0}ms` } as CSSProperties;
  return (
    <li
      style={style}
      className="reveal grid grid-cols-[var(--gutter-width)_minmax(0,1fr)_auto] items-baseline gap-x-16 gap-y-4 gutter:grid-cols-[var(--gutter-width)_var(--space-96)_minmax(0,1fr)_var(--gutter-width)]"
    >
      <span className="type-mono-figure text-ink-faint">{step.n}</span>
      <span className="type-label text-ink-muted">{step.label}</span>
      <span className="type-body-compact col-start-2 col-end-4 row-start-2 flex min-w-0 items-baseline gap-8 gutter:col-auto gutter:row-auto">
        {step.status && (
          <span aria-hidden="true" className={glyphColor[step.status]}>
            {statusGlyph[step.status]}
          </span>
        )}
        <span className={`min-w-0 break-words ${step.status ? "text-ink-muted" : "text-ink"}`}>
          {step.status && <span className="sr-only">{spoken[step.status]}</span>}
          {step.detail}
        </span>
      </span>
      <span className="type-mono-figure col-start-3 row-start-1 text-right text-ink-faint tabular-nums gutter:col-auto gutter:row-auto">
        {step.msLabel ?? formatDuration(step.ms)}
      </span>
    </li>
  );
}

export function AgentTimeline({ steps }: { steps: readonly TimelineStep[] }) {
  return (
    <ol aria-label="Agent steps" className="flex flex-col gap-8 border-b border-rule p-16 gutter:px-24">
      {steps.map((step) => (
        <StepRow key={step.n} step={step} />
      ))}
    </ol>
  );
}
