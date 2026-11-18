"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { DropArea, FilePicker } from "@/components/Screen/FileLoading";
import { PendingButton } from "@/components/Screen/PendingButton";
import { compactMuted, GlyphLine, Rail, smallText, strongText } from "@/components/Screen/parts";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Table, type TableColumn } from "@/components/ui/Table";
import {
  sampleColumns,
  sampleDataset,
  sampleFixes,
  sampleNextSteps,
  sampleOtherDatasets,
  sampleProfile,
  type SampleProfileRow,
} from "@/lib/sample/dataset";
import type { Fix } from "@/lib/types";

const panel = "overflow-hidden rounded-card border border-rule bg-surface shadow-card";
const rowLine = "flex flex-wrap items-center gap-x-16 gap-y-8 border-b border-rule px-24 py-12 last:border-b-0";

const profileColumns: readonly TableColumn<SampleProfileRow>[] = [
  { key: "name", header: "Column", cell: (row) => row.name, rowHeader: true },
  { key: "type", header: "Type", cell: (row) => row.type, tone: "faint" },
  {
    key: "missing",
    header: "Missing",
    align: "right",
    tone: "muted",
    cell: (row) =>
      row.flagged ? (
        <span className="text-ink">
          <span aria-hidden="true" className="text-warning">
            ⚠{" "}
          </span>
          {row.missing}
        </span>
      ) : (
        row.missing
      ),
  },
  { key: "sample", header: "Sample", cell: (row) => row.sample, tone: "muted" },
];

function SectionHead({ title, aside, level = 2 }: { title: string; aside?: ReactNode; level?: 1 | 2 | 3 }) {
  const Heading = `h${level}` as "h1" | "h2" | "h3";
  return (
    <div className="mb-16 flex flex-wrap items-baseline justify-between gap-16">
      <Heading className={level === 3 ? "type-label" : "type-display-title"}>{title}</Heading>
      {aside}
    </div>
  );
}

export function Loaded() {
  const [fixes, setFixes] = useState<Record<string, Fix["state"]>>(() =>
    Object.fromEntries(sampleFixes.map((fix) => [fix.id, fix.state])),
  );
  const [confirmed, setConfirmed] = useState(
    () => new Set(sampleColumns.filter((column) => column.confirmed).map((column) => column.name)),
  );
  const [keyConfirmed, setKeyConfirmed] = useState(false);

  const setFix = (id: string, state: Fix["state"]) => setFixes((all) => ({ ...all, [id]: state }));
  const fixedCount = sampleFixes.filter((fix) => fixes[fix.id] === "applied").length;
  const unconfirmed = sampleColumns.length - confirmed.size;

  return (
    <div className="flex flex-col gap-48">
      <Rail label="CLEAN">
        <SectionHead
          level={1}
          title="Fix what would make answers wrong."
          aside={
            <div className="flex items-baseline gap-16">
              <span className="type-mono-figure text-ink-muted">
                {fixedCount} of {sampleFixes.length} fixed
              </span>
              <Button
                size="sm"
                onClick={() =>
                  setFixes(Object.fromEntries(sampleFixes.map((fix) => [fix.id, "undone"])))
                }
              >
                Undo all
              </Button>
            </div>
          }
        />
        <ul className={panel}>
          {sampleFixes.map((fix) => {
            const state = fixes[fix.id];
            return (
              <li key={fix.id} className={rowLine}>
                <span className="type-mono-figure w-96 shrink-0">
                  {fix.column === "*" ? "all rows" : fix.column}
                </span>
                <div className="min-w-0 flex-[1_1_var(--sidebar-width)]">
                  <p className="type-body-compact">{fix.problem}</p>
                  <p className="type-mono-figure text-ink-muted">{fix.evidence}</p>
                </div>
                <div className="flex flex-wrap items-center gap-8">
                  {state === "undone" ? (
                    <>
                      <Button variant="primary" size="sm" onClick={() => setFix(fix.id, "applied")}>
                        {fix.actionLabel}
                      </Button>
                      <Button size="sm" onClick={() => setFix(fix.id, "left")}>
                        Leave as is
                      </Button>
                    </>
                  ) : (
                    <>
                      <GlyphLine status={state === "applied" ? "good" : "warning"}>
                        {state === "applied" ? fix.fixedLabel : "Left as is"}
                      </GlyphLine>
                      <Button size="sm" onClick={() => setFix(fix.id, "undone")}>
                        Undo
                      </Button>
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
        <p className={`mt-12 max-w-measure-prose ${compactMuted}`}>
          Your file is never changed. Fixes are applied to the copy in this tab, each one can be undone,
          and every answer lists the fixes it was computed after.
        </p>
      </Rail>

      <Rail label="MEANING">
        <SectionHead
          title="Confirm what each column means."
          aside={
            <span className="type-mono-figure text-ink-muted tabular-nums">
              {confirmed.size} of {sampleColumns.length} confirmed
            </span>
          }
        />
        <ul className={panel}>
          {sampleColumns.map((column) => {
            const done = confirmed.has(column.name);
            return (
              <li key={column.name} className={rowLine}>
                <span className="type-mono-figure w-96 shrink-0">{column.name}</span>
                <span className="type-mono-figure w-64 shrink-0 text-ink-faint">{column.type}</span>
                <span
                  className={`type-body-compact min-w-0 flex-[1_1_var(--sidebar-width)] ${done ? "text-ink" : "text-ink-muted"}`}
                >
                  {column.meaning}
                </span>
                <div className="flex flex-wrap items-center gap-8">
                  {done ? (
                    <GlyphLine status="good">Confirmed</GlyphLine>
                  ) : (
                    <Button
                      variant="primary"
                      size="sm"
                      aria-label={`Confirm ${column.name}`}
                      onClick={() => setConfirmed((all) => new Set(all).add(column.name))}
                    >
                      Confirm
                    </Button>
                  )}
                  <PendingButton
                    size="sm"
                    aria-label={`Edit ${column.name}`}
                    note="Editing arrives with the data engine."
                  >
                    Edit
                  </PendingButton>
                </div>
              </li>
            );
          })}
        </ul>
        <p className={`mt-12 max-w-measure-prose ${compactMuted}`}>
          Unconfirmed columns do not block asking. They are flagged on any answer that uses one. What
          confirming changes is measured on <Link href="/accuracy" className="underline">the evaluation page</Link>.
        </p>
      </Rail>

      <Rail label="JOIN">
        <SectionHead
          level={3}
          title="Relate a second dataset"
          aside={<span className={smallText}>Optional. One question can then draw on both</span>}
        />
        <div className={`${panel} grid gutter:grid-cols-3`}>
          <div className="border-b border-rule p-24 gutter:border-r gutter:border-b-0">
            <p className="type-mono-eyebrow text-ink-faint">TABLE A · LOADED</p>
            <p className="type-mono-figure mt-8 break-words">{sampleDataset.fileName}</p>
            <p className="type-mono-figure text-ink-muted">{sampleDataset.detail}</p>
          </div>
          <div className="border-b border-rule p-24 gutter:border-r gutter:border-b-0">
            <p className="type-mono-eyebrow text-ink-faint">TABLE B · LOADED</p>
            <p className="type-mono-figure mt-8 break-words">ph_population_2025.csv</p>
            <p className="type-mono-figure text-ink-muted">1,634 rows · 4 cols</p>
          </div>
          <div className="p-24">
            <p className="type-mono-eyebrow text-ink-faint">PROPOSED KEY</p>
            <p className="type-mono-figure mt-8 flex flex-wrap gap-8">
              a.district <span aria-hidden="true" className="text-accent">=</span> b.province
            </p>
            <div className="mt-8 flex flex-wrap items-start gap-8">
              {keyConfirmed ? (
                <GlyphLine status="good">Key confirmed</GlyphLine>
              ) : (
                <Button variant="primary" size="sm" onClick={() => setKeyConfirmed(true)}>
                  Confirm key
                </Button>
              )}
              <PendingButton size="sm" note="Choosing a key arrives with the data engine.">
                Choose another
              </PendingButton>
            </div>
          </div>
        </div>
        <div className="mt-12 flex flex-col gap-8">
          <GlyphLine status="good" className="type-body-compact">
            <span className="font-medium text-ink-muted">Matched</span> 1,598 of 1,634 province names match a
            district exactly
          </GlyphLine>
          <GlyphLine status="warning" className="type-body-compact">
            <span className="font-medium text-ink-muted">Caveat</span> 36 do not. Any answer joining these two
            will say how many rows it dropped
          </GlyphLine>
        </div>
        <p className={`mt-12 max-w-measure-prose ${compactMuted}`}>
          The agent proposes the key and you confirm it. Multi-table questions are reported as their own
          band on <Link href="/accuracy" className="underline">the evaluation page</Link>, because an average
          that hides a weak band is dishonest.
        </p>
      </Rail>

      <Rail label="PROFILE">
        <SectionHead level={3} title="Types, gaps and a sample" />
        <Table
          label="Column profile"
          columns={profileColumns}
          rows={sampleProfile}
          rowKey={(row) => row.name}
        />
        <div className="mt-12">
          <GlyphLine status="warning" className="type-body-compact text-ink-muted">
            Caveat · <span className="text-ink">usd_price is missing for 41.8% of rows, all before 2016. Any
            answer using it will say so.</span>
          </GlyphLine>
        </div>
      </Rail>

      <Rail>
        <SectionHead level={3} title="What happens next" />
        <ol className="tile-grid gap-px border border-rule bg-rule">
          {sampleNextSteps.map((step) => (
            <li key={step.n} className="bg-surface p-24">
              <span className="type-mono-figure text-accent">{step.n}</span>
              <h4 className={`mt-8 ${strongText}`}>{step.title}</h4>
              <p className={`mt-4 ${smallText}`}>{step.text}</p>
            </li>
          ))}
        </ol>
      </Rail>

      <Rail>
        <SectionHead level={3} title="Work on something else" />
        <ul className="tile-grid gap-16">
          <li className="flex flex-col gap-8 rounded-card border border-rule-strong bg-surface p-24 shadow-card">
            <span className="type-mono-eyebrow text-ink-faint">AGRICULTURE</span>
            <h4 className="type-display-answer font-medium">{sampleDataset.title}</h4>
            <span className="type-mono-figure text-ink-muted tabular-nums">1,204,338 rows · Parquet</span>
            <div className="mt-auto pt-4">
              <GlyphLine status="good">Loaded</GlyphLine>
            </div>
          </li>
          {sampleOtherDatasets.map((dataset) => (
            <li key={dataset.name} className="flex flex-col items-start gap-8 rounded-card border border-rule bg-surface p-24 shadow-card">
              <span className="type-mono-eyebrow text-ink-faint">{dataset.kind}</span>
              <h4 className="type-display-answer font-medium">{dataset.name}</h4>
              <span className="type-mono-figure text-ink-muted tabular-nums">{dataset.meta}</span>
              <div className="mt-auto pt-4">
                <PendingButton variant="quiet" size="sm">
                  Load and ask <span className="sr-only">{dataset.name}</span> →
                </PendingButton>
              </div>
            </li>
          ))}
        </ul>
        <DropArea className="mt-16 flex flex-col items-center gap-12 rounded-card border border-dashed border-rule-strong bg-surface-sunk p-24 text-center">
          <p>Drop a CSV, TSV, JSON or Parquet file</p>
          <FilePicker>Choose file</FilePicker>
          <p className="type-mono-figure text-ink-muted tabular-nums">
            Up to [SIZE LIMIT] · [ROW LIMIT] · read in this tab, not uploaded
          </p>
        </DropArea>
      </Rail>

      <div className="border-t border-rule pt-24">
        <Rail>
          <div className="flex flex-wrap items-center justify-between gap-16">
            <p className={`max-w-measure-prose ${compactMuted}`}>
              {unconfirmed === 0
                ? "Every column is confirmed."
                : `${unconfirmed} ${unconfirmed === 1 ? "column is" : "columns are"} still unconfirmed. You can ask anyway, and answers that use them will carry a caveat.`}
            </p>
            <ButtonLink href="/analyst" size="lg">
              Continue to Analyst
            </ButtonLink>
          </div>
        </Rail>
      </div>
    </div>
  );
}
