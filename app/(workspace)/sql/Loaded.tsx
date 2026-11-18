"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { PendingButton } from "@/components/Screen/PendingButton";
import { cardBox, compactMuted, GlyphLine, Rail, smallText, strongText } from "@/components/Screen/parts";
import { Button } from "@/components/ui/Button";
import { Segmented } from "@/components/ui/Segmented";
import { Table, type TableColumn } from "@/components/ui/Table";
import {
  sqlEngineError,
  sqlExamples,
  sqlGuardError,
  sqlResultRows,
  sqlTableColumns,
  tokenizeSqlLine,
  type SqlExampleId,
  type SqlResultRow,
  type SqlToken,
} from "@/lib/sample/sql-lab";

const exampleOptions = (Object.keys(sqlExamples) as SqlExampleId[]).map((value) => ({
  value,
  label: sqlExamples[value].label,
}));

const tokenClass: Record<SqlToken["kind"], string> = {
  keyword: "text-accent-hover",
  string: "text-ink",
  comment: "text-ink-muted",
  plain: "text-ink",
};

const resultColumns: readonly TableColumn<SqlResultRow>[] = [
  { key: "district", header: "district", cell: (row) => row.district, rowHeader: true },
  { key: "price", header: "avg_price", cell: (row) => row.price, align: "right" },
  { key: "records", header: "records", cell: (row) => row.records, align: "right", tone: "muted" },
];

export function Outcome({
  status,
  title,
  error,
  children,
}: {
  status: "critical" | "warning";
  title: ReactNode;
  error: string;
  children: ReactNode;
}) {
  return (
    <div
      className={`flex flex-col gap-12 rounded-lg border border-l-4 border-rule-strong bg-surface-inset p-24 ${status === "critical" ? "border-l-critical" : "border-l-warning"}`}
    >
      <GlyphLine status={status} className={strongText}>
        {title}
      </GlyphLine>
      {children}
      <pre tabIndex={0} className="type-mono-code overflow-x-auto rounded-sm bg-surface-sunk p-12 text-ink-muted">
        {error}
      </pre>
    </div>
  );
}

export function Loaded() {
  const [exampleId, setExampleId] = useState<SqlExampleId>("ok");
  const example = sqlExamples[exampleId];

  return (
    <div className="flex flex-col gap-32">
      <Rail>
        <div className="flex flex-wrap items-end justify-between gap-16">
          <div>
            <h1 className="type-display-title">Query console</h1>
            <p className={`mt-4 ${compactMuted}`}>prices · 1,204,338 rows · read-only · runs in this tab</p>
          </div>
          <div className="flex flex-wrap items-center gap-12">
            <span className="type-mono-figure text-ink-muted">Try:</span>
            <Segmented
              label="Example queries"
              options={exampleOptions}
              value={exampleId}
              onChange={setExampleId}
            />
          </div>
        </div>
      </Rail>

      <Rail label="QUERY">
        <div className="flex flex-wrap items-start gap-24">
          <aside className={`split-side p-16 ${cardBox}`}>
            <h2 className="type-label px-4 pb-8 text-ink-muted">Tables you can query</h2>
            <div className="type-mono-figure flex items-center gap-8 rounded-md bg-accent-wash-soft px-8 py-4">
              <span aria-hidden="true" className="text-accent">
                ▣
              </span>
              <span className="flex-1">prices</span>
              <span className="text-ink-muted">8 cols</span>
            </div>
            <ul className="mt-4 flex flex-col">
              {sqlTableColumns.map((column) => (
                <li key={column.name} className="type-mono-figure flex justify-between gap-8 py-4 pr-8 pl-24">
                  <span className="text-ink-muted">{column.name}</span>
                  <span className="text-ink-faint">{column.type}</span>
                </li>
              ))}
            </ul>
            <p className={`mt-12 border-t border-rule pt-12 ${smallText}`}>
              Click a name to paste it. The second dataset joins in as{" "}
              <span className="type-mono-figure text-ink">regions</span> when one is loaded.
            </p>
          </aside>

          <div className="split-main flex flex-col gap-16">
            <section aria-label="Query editor" className={`overflow-hidden ${cardBox}`}>
              <div className="flex flex-wrap items-center justify-between gap-12 border-b border-rule px-16 py-12">
                <p className="flex items-center gap-8">
                  <span className="type-mono-figure text-ink-muted">untitled.sql</span>
                  <span className="type-label font-normal text-ink-muted">· unsaved</span>
                </p>
                <div className="flex flex-wrap items-center gap-12">
                  <span className="type-mono-figure text-ink-muted">Ctrl+Enter to run</span>
                  <PendingButton variant="primary" note="Running queries arrives with the data engine.">
                    Run
                  </PendingButton>
                </div>
              </div>
              <ol tabIndex={0} aria-label="SQL" className="type-mono-code overflow-x-auto bg-surface-sunk p-16">
                {example.lines.map((line, index) => (
                  <li key={line} className="grid grid-cols-[var(--space-32)_minmax(max-content,1fr)] gap-12">
                    <span aria-hidden="true" className="text-right text-ink-faint select-none">
                      {index + 1}
                    </span>
                    <code className="whitespace-pre">
                      {tokenizeSqlLine(line).map((token, tokenIndex) => (
                        <span key={tokenIndex} className={tokenClass[token.kind]}>
                          {token.text}
                        </span>
                      ))}
                    </code>
                  </li>
                ))}
              </ol>
              <div className="flex flex-wrap items-center justify-between gap-12 border-t border-rule bg-surface-inset px-16 py-8">
                <GlyphLine status={example.status}>{example.guard}</GlyphLine>
                <span className="type-mono-figure text-ink-muted">{example.timing}</span>
              </div>
            </section>

            {exampleId === "ok" && (
              <section aria-label="Query result" className="flex flex-col gap-8">
                <div className="flex flex-wrap items-baseline justify-between gap-12">
                  <h2 className="type-button">5 rows returned</h2>
                  <div className="flex items-center gap-4">
                    <Link href="/dashboard" className="type-button">
                      Chart this
                    </Link>
                    <PendingButton variant="quiet" size="sm" note="Export arrives with the data engine.">
                      Export CSV
                    </PendingButton>
                  </div>
                </div>
                <Table
                  label="Query result rows"
                  columns={resultColumns}
                  rows={sqlResultRows}
                  rowKey={(row) => row.district}
                />
              </section>
            )}

            {exampleId === "blocked" && (
              <Outcome status="critical" title="Refused before it ran" error={sqlGuardError}>
                <p className="type-nav max-w-measure-prose font-normal text-ink-muted">
                  The parser found a <span className="type-mono-figure text-ink">DELETE</span> statement. This
                  console allows one read-only <span className="type-mono-figure text-ink">SELECT</span> at a
                  time, so nothing was sent to the engine. The same guard runs on every query the Analyst
                  writes.
                </p>
              </Outcome>
            )}

            {exampleId === "failed" && (
              <Outcome status="warning" title="The engine could not find that column" error={sqlEngineError}>
                <p className="type-nav max-w-measure-prose font-normal text-ink-muted">
                  It ran and failed, which is the useful kind of failure: no rows came back and nothing was
                  guessed.
                </p>
                <div className="flex flex-wrap items-center gap-12">
                  <Button onClick={() => setExampleId("ok")}>Use district</Button>
                  <span className={`min-w-0 flex-[1_1_var(--sidebar-width)] ${smallText}`}>
                    When the Analyst hits this, it reads the error, rewrites the query once and runs again. The
                    repair is kept in the answer’s record.
                  </span>
                </div>
              </Outcome>
            )}
          </div>
        </div>
      </Rail>

      <div className="border-t border-rule pt-24">
        <Rail>
          <div className="flex flex-wrap items-center justify-between gap-16">
            <div className="max-w-measure-prose">
              <GlyphLine status="good">
                SQL Lab is here for checking the Analyst, not replacing it. Nothing on this page calls the
                model, and files you open are read in this tab.
              </GlyphLine>
            </div>
            <Link href="/analyst" className="type-button">
              Back to the Analyst
            </Link>
          </div>
        </Rail>
      </div>
    </div>
  );
}
