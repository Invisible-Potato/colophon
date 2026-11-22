"use client";

import { useState } from "react";
import { GlyphLine, smallText } from "@/components/Screen/parts";
import { Chip } from "@/components/ui/Chip";
import { seconds, TYPE_LABELS, type GoldRow } from "@/lib/results";

const sqlBox = "type-mono-figure overflow-x-auto whitespace-pre-wrap rounded-md border border-rule bg-surface-inset p-12";

export function QuestionList({ rows }: { rows: readonly GoldRow[] }) {
  const [failuresOnly, setFailuresOnly] = useState(false);
  const failures = rows.filter((row) => !row.pass);
  const shown = failuresOnly ? failures : rows;

  return (
    <section aria-labelledby="questions-heading" className="flex flex-col gap-16">
      <div className="flex flex-wrap items-baseline justify-between gap-16">
        <h2 id="questions-heading" className="type-display-title">
          Every question, pass or fail.
        </h2>
        <div className="flex flex-wrap gap-8">
          <Chip selected={!failuresOnly} onClick={() => setFailuresOnly(false)}>
            All {rows.length}
          </Chip>
          <Chip selected={failuresOnly} onClick={() => setFailuresOnly(true)}>
            Failures only ({failures.length})
          </Chip>
        </div>
      </div>
      <div className="overflow-hidden rounded-card border border-rule bg-surface shadow-card">
        <ul>
          {shown.map((item) => (
            <li key={item.key} className="border-b border-rule px-24 py-12">
              <div className="grid gap-x-16 gap-y-4 gutter:grid-cols-[var(--space-96)_var(--space-96)_minmax(0,1fr)_var(--space-96)] gutter:items-baseline">
                <span className="type-mono-figure text-ink-faint">
                  {item.id}
                  {item.condition === "raw" && <span className="block">raw</span>}
                </span>
                <GlyphLine status={item.pass ? "good" : "critical"} className="type-body-compact font-medium text-ink-muted">
                  {item.pass ? "Passed" : "Failed"}
                </GlyphLine>
                <div className="min-w-0">
                  <p className="type-body-compact">{item.question}</p>
                  {item.note && <p className={`mt-4 ${smallText}`}>{item.note}</p>}
                </div>
                <span className="type-label font-normal text-ink-faint gutter:text-right">
                  {TYPE_LABELS[item.type]}
                  {item.requires_cleaning && <span className="block">messy data</span>}
                </span>
              </div>
              {(item.sql || item.reference_sql) && (
                <details className="mt-8 gutter:ml-[calc(var(--space-96)*2+var(--space-32))]">
                  <summary className={`cursor-pointer ${smallText}`}>
                    The SQL{item.reference_sql ? " and the reference" : ""} · {seconds(item.ms)}
                    {item.repairs > 0 ? ` · ${item.repairs} ${item.repairs === 1 ? "repair" : "repairs"}` : ""}
                  </summary>
                  <div className="mt-8 flex flex-col gap-8">
                    {item.sql && (
                      <div>
                        <p className={smallText}>What it ran</p>
                        <pre className={sqlBox}>{item.sql}</pre>
                      </div>
                    )}
                    {item.reference_sql && (
                      <div>
                        <p className={smallText}>The reference answer</p>
                        <pre className={sqlBox}>{item.reference_sql.trim()}</pre>
                      </div>
                    )}
                  </div>
                </details>
              )}
            </li>
          ))}
        </ul>
        <p className={`px-24 py-12 ${smallText}`}>
          Showing {shown.length} of {failuresOnly ? `${failures.length} failures` : `${rows.length} answers`}. A question
          marked raw was asked again on the practice copy before cleaning.
        </p>
      </div>
    </section>
  );
}
