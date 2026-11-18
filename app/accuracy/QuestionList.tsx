"use client";

import { useState } from "react";
import { GlyphLine, smallText } from "@/components/Screen/parts";
import { Chip } from "@/components/ui/Chip";
import { sampleQuestions } from "@/lib/accuracy-sample";

export function QuestionList() {
  const [failuresOnly, setFailuresOnly] = useState(false);
  const shown = failuresOnly
    ? sampleQuestions.filter((item) => item.status === "critical")
    : sampleQuestions;

  return (
    <section aria-labelledby="questions-heading" className="flex flex-col gap-16">
      <div className="flex flex-wrap items-baseline justify-between gap-16">
        <h2 id="questions-heading" className="type-display-title">
          Every question, pass or fail.
        </h2>
        <div className="flex flex-wrap gap-8">
          <Chip selected={!failuresOnly} onClick={() => setFailuresOnly(false)}>
            All 51
          </Chip>
          <Chip selected={failuresOnly} onClick={() => setFailuresOnly(true)}>
            Failures only
          </Chip>
        </div>
      </div>
      <div className="overflow-hidden rounded-card border border-rule bg-surface shadow-card">
        <ul>
          {shown.map((item) => (
            <li
              key={item.id}
              className="grid gap-x-16 gap-y-4 border-b border-rule px-24 py-12 gutter:grid-cols-[var(--space-64)_var(--space-96)_minmax(0,1fr)_var(--space-96)] gutter:items-baseline"
            >
              <span className="type-mono-figure text-ink-faint">{item.id}</span>
              <GlyphLine status={item.status} className="type-body-compact font-medium text-ink-muted">
                {item.status === "good" ? "Passed" : "Failed"}
              </GlyphLine>
              <div className="min-w-0">
                <p className="type-body-compact">{item.question}</p>
                {item.note && <p className={`mt-4 ${smallText}`}>{item.note}</p>}
              </div>
              <span className="type-label font-normal text-ink-faint gutter:text-right">{item.type}</span>
            </li>
          ))}
        </ul>
        <p className={`px-24 py-12 ${smallText}`}>
          Showing {failuresOnly ? "3 of 11 failures" : "6 of 51 questions"}. The full list, with the
          reference SQL for each, is one click further.
        </p>
      </div>
    </section>
  );
}
