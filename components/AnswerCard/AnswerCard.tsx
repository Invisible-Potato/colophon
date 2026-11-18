"use client";

import Link from "next/link";
import { useState } from "react";
import { AgentTimeline } from "@/components/AgentTimeline/AgentTimeline";
import { BarList } from "@/components/Screen/BarList";
import { PendingButton } from "@/components/Screen/PendingButton";
import { compactMuted, GlyphLine, smallText } from "@/components/Screen/parts";
import { Button } from "@/components/ui/Button";
import { Table, type TableColumn } from "@/components/ui/Table";
import {
  sampleAnswerBars,
  sampleChecks,
  sampleQuestion,
  sampleResultRows,
  sampleSentBody,
  sampleSql,
  sampleSteps,
  type SampleResultRow,
} from "@/lib/sample/analyst";

const tabs = [
  { id: "answer", label: "Answer" },
  { id: "sql", label: "SQL" },
  { id: "rows", label: "Rows 412" },
  { id: "sent", label: "Sent 1.4 kB" },
  { id: "checks", label: "Checks 4✓ 1⚠" },
] as const;

type TabId = (typeof tabs)[number]["id"];

const rowColumns: readonly TableColumn<SampleResultRow>[] = [
  { key: "district", header: "district", cell: (row) => row.district, rowHeader: true },
  { key: "pct", header: "pct", cell: (row) => row.pct, align: "right" },
  { key: "months", header: "months", cell: (row) => row.months, align: "right" },
];

const codeWell =
  "type-mono-code overflow-x-auto rounded-sm border border-rule bg-surface-sunk p-16 text-ink";

export function AnswerCard() {
  const [tab, setTab] = useState<TabId>("answer");
  const [pinned, setPinned] = useState(false);

  return (
    <article className="overflow-hidden rounded-card border border-rule bg-surface shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-x-24 gap-y-8 border-b border-rule px-16 py-16 gutter:px-24">
        <h2 className={compactMuted}>{sampleQuestion}</h2>
        <div className="flex items-center gap-16">
          <span className="type-mono-figure text-ink-faint">01:08</span>
          <Button size="sm" onClick={() => setPinned((value) => !value)}>
            {pinned ? "Pinned" : "Pin chart"}
          </Button>
        </div>
      </div>

      <AgentTimeline steps={sampleSteps} />

      <div className="grid gap-32 p-24 gutter:grid-cols-2 gutter:pl-[calc(var(--space-24)+var(--gutter-width)+var(--space-16))]">
        <div className="flex min-w-0 flex-col gap-12">
          <p className="type-display-answer max-w-measure-prose">
            Nueva Ecija, up{" "}
            <button
              type="button"
              aria-label="34%, show the rows behind this figure"
              onClick={() => setTab("rows")}
              className="cursor-pointer border-b-2 border-accent"
            >
              34%
            </button>{" "}
            between January and September 2025.
          </p>
          <p className={compactMuted}>
            Rice rose from ₱48.20 to ₱64.60 per kilo. Two districts were excluded for reporting fewer than
            three months.
          </p>
          <p className="type-mono-figure text-ink-faint tabular-nums">
            2.5 s · 1,840 tokens · $0.0003 · sample model
          </p>
          <div className="border-t border-rule pt-12">
            <GlyphLine status="good">
              Computed after 3 fixes: 412 dates reparsed · 1 total row removed · price converted to number.{" "}
              <Link href="/dataset" className="underline">
                See them
              </Link>
            </GlyphLine>
          </div>
        </div>
        <figure className="flex min-w-0 flex-col gap-8">
          <figcaption className="type-label text-ink-muted">Price change by district, Jan–Sep 2025</figcaption>
          <BarList bars={sampleAnswerBars} />
        </figure>
      </div>

      <div role="tablist" aria-label="Receipts" className="flex flex-wrap border-t border-rule bg-bg px-16 gutter:px-24">
        {tabs.map((item) => {
          const selected = item.id === tab;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              id={`tab-${item.id}`}
              aria-selected={selected}
              aria-controls="receipt-panel"
              onClick={() => setTab(item.id)}
              className={`type-mono-tab cursor-pointer border-b-2 px-12 py-12 pointer-coarse:min-h-target-min ${
                selected ? "border-accent text-ink" : "border-transparent font-normal text-ink-muted"
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      <div
        id="receipt-panel"
        role="tabpanel"
        aria-labelledby={`tab-${tab}`}
        className="p-24 gutter:pl-[calc(var(--space-24)+var(--gutter-width)+var(--space-16))]"
      >
        {tab === "answer" && (
          <p className={`max-w-measure-prose ${compactMuted}`}>
            Click any figure in the answer to jump to the rows behind it. Edit the SQL and re-run, and the
            card is marked <span className="text-ink">edited by you</span>.
          </p>
        )}
        {tab === "sql" && (
          <div className="flex flex-col gap-12">
            <pre tabIndex={0} className={codeWell}>
              {sampleSql}
            </pre>
            <div>
              <PendingButton variant="primary" note="Running queries arrives with the data engine.">
                Re-run
              </PendingButton>
            </div>
          </div>
        )}
        {tab === "rows" && (
          <Table
            label="Rows behind the answer"
            columns={rowColumns}
            rows={sampleResultRows}
            rowKey={(row) => row.district}
            isRowCurrent={(row) => row.district === "Nueva Ecija"}
          />
        )}
        {tab === "sent" && (
          <div className="flex flex-col gap-12">
            <p className={compactMuted}>
              Request 1 of 2, <span className="type-mono-figure text-ink tabular-nums">1,412 bytes</span>. Column
              names and types go out. No row values do.
            </p>
            <pre tabIndex={0} className={codeWell}>
              {sampleSentBody}
            </pre>
            <p className={smallText}>
              Requests on the free tier may be used by the model provider to improve its products. Add your
              own key to change that.
            </p>
          </div>
        )}
        {tab === "checks" && (
          <ul className="flex flex-col gap-8">
            {sampleChecks.map((check) => (
              <li key={check.text}>
                <GlyphLine status={check.status} className="type-body-compact">
                  <span className="font-medium text-ink-muted">{check.word}</span> {check.text}
                </GlyphLine>
              </li>
            ))}
          </ul>
        )}
      </div>
    </article>
  );
}
