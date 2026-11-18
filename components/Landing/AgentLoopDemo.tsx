"use client";

import { useState, type CSSProperties } from "react";
import { AgentTimeline } from "@/components/AgentTimeline/AgentTimeline";
import { Button } from "@/components/ui/Button";
import { demoBars, demoQuestion, demoSteps, demoTabs, demoTiming } from "@/lib/landing";

const delay = (ms: number) => ({ "--reveal-delay": `${ms}ms` }) as CSSProperties;

function DemoRun() {
  const widest = demoBars[0].percent;
  return (
    <>
      <AgentTimeline steps={demoSteps} />

      <div className="grid gap-32 p-24 gutter:grid-cols-2 gutter:pl-[calc(var(--space-24)+var(--gutter-width)+var(--space-16))]">
        <div className="flex min-w-0 flex-col gap-12">
          <p style={delay(demoTiming.answerMs)} className="reveal type-display-answer max-w-measure-prose">
            Nueva Ecija, up <span className="border-b-2 border-accent">34%</span> between January and
            September 2025.
          </p>
          <p style={delay(demoTiming.supportingMs)} className="reveal type-body-compact text-ink-muted">
            Rice rose from ₱48.20 to ₱64.60 per kilo. Two districts were excluded for reporting fewer
            than three months.
          </p>
        </div>

        <figure className="flex min-w-0 flex-col gap-8">
          <figcaption style={delay(demoTiming.supportingMs)} className="reveal type-label text-ink-muted">
            Price change by district, Jan–Sep 2025
          </figcaption>
          <ul className="flex flex-col gap-8">
            {demoBars.map((bar, index) => {
              const barDelay = demoTiming.barsMs + index * demoTiming.staggerMs;
              return (
                <li
                  key={bar.label}
                  className="grid grid-cols-[var(--space-96)_minmax(0,1fr)_var(--space-48)] items-center gap-12"
                >
                  <span style={delay(barDelay)} className="reveal type-label font-normal">
                    {bar.label}
                  </span>
                  <span aria-hidden="true" className="block">
                    <span
                      style={{ ...delay(barDelay), width: `${(bar.percent / widest) * 100}%` }}
                      className="grow-bar block h-12 bg-chart-primary"
                    />
                  </span>
                  <span
                    style={delay(demoTiming.valuesMs + index * demoTiming.staggerMs)}
                    className="reveal type-mono-figure text-right tabular-nums"
                  >
                    {bar.percent}%
                  </span>
                </li>
              );
            })}
          </ul>
        </figure>
      </div>
    </>
  );
}

export function AgentLoopDemo() {
  const [run, setRun] = useState(0);

  return (
    <section
      aria-label="Example of an answer with its receipts"
      className="overflow-hidden rounded-lg border border-rule bg-surface shadow-raised"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-24 gap-y-4 border-b border-rule px-16 py-16 gutter:px-24">
        <p className="type-body-compact text-ink-muted">{demoQuestion}</p>
        <p className="type-mono-figure text-ink-faint">Example run · sample figures</p>
      </div>

      {/* A new key restarts every animation in the run. */}
      <div key={run} data-testid="demo-run">
        <DemoRun />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-24 gap-y-8 border-t border-rule bg-bg px-16 gutter:px-24">
        <ul aria-label="Receipts in a real answer" className="flex flex-wrap">
          <li className="type-mono-tab border-b-2 border-accent px-12 py-12 text-ink">Answer</li>
          {demoTabs.map((tab) => (
            <li key={tab} className="type-mono-tab px-12 py-12 font-normal text-ink-muted">
              {tab}
            </li>
          ))}
        </ul>
        <Button variant="quiet" onClick={() => setRun((value) => value + 1)}>
          Run it again
        </Button>
      </div>
    </section>
  );
}
