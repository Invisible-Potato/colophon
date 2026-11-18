"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { BarList } from "@/components/Screen/BarList";
import { PendingButton } from "@/components/Screen/PendingButton";
import { compactMuted, GlyphLine, Rail, smallText } from "@/components/Screen/parts";
import { Segmented } from "@/components/ui/Segmented";
import {
  reportParts,
  sampleCommodityRise,
  sampleDistrictRise,
  sampleReportFixes,
  sampleReportKpis,
  sampleReportSql,
  type ReportPartId,
} from "@/lib/sample/reporting";

const formats = [
  { value: "pdf", label: "PDF" },
  { value: "docx", label: "Word" },
  { value: "md", label: "Markdown" },
] as const;

type Format = (typeof formats)[number]["value"];

function PaperSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="type-mono-eyebrow mb-8 text-accent">{title}</h2>
      {children}
    </section>
  );
}

export function Loaded() {
  const [format, setFormat] = useState<Format>("pdf");
  const [parts, setParts] = useState<Record<ReportPartId, boolean>>(
    () =>
      Object.fromEntries(reportParts.map((part) => [part.id, part.on])) as Record<ReportPartId, boolean>,
  );

  return (
    <div className="flex flex-col gap-32">
      <Rail>
        <div className="flex flex-wrap items-end justify-between gap-16">
          <div>
            <h1 className="type-display-title">Rice prices, Jan–Sep 2025</h1>
            <p className={`mt-4 ${compactMuted}`}>Draft · from wfp_food_prices.parquet · last changed 16 Nov</p>
          </div>
          <div className="flex flex-wrap items-start gap-12">
            <Segmented label="File type" options={formats} value={format} onChange={setFormat} />
            <PendingButton variant="primary" note="Downloads arrive with the Reports phase.">
              Download report
            </PendingButton>
          </div>
        </div>
      </Rail>

      <Rail label="BUILD">
        <div className="flex flex-wrap items-start gap-24">
          <div className="split-side flex flex-col gap-16">
            <div className="rounded-lg border border-rule bg-surface p-16 shadow-raised">
              <h2 className="type-label px-4 pb-8 text-ink-muted">What goes in</h2>
              <div className="flex flex-col gap-4">
                {reportParts.map((part) => {
                  const on = parts[part.id];
                  return (
                    <button
                      key={part.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setParts((all) => ({ ...all, [part.id]: !all[part.id] }))}
                      className={`flex w-full cursor-pointer items-start gap-12 rounded-md border border-rule px-12 py-8 text-left text-ink transition-colors duration-(--motion-fast) hover:border-rule-strong ${on ? "bg-accent-wash-soft" : ""}`}
                    >
                      <span
                        aria-hidden="true"
                        className={`type-label mt-px flex size-16 shrink-0 items-center justify-center rounded-sm border ${on ? "border-accent bg-accent text-on-accent" : "border-ink-faint"}`}
                      >
                        {on ? "✓" : ""}
                      </span>
                      <span>
                        <span className="type-button block">{part.name}</span>
                        <span className={`block ${smallText}`}>{part.from}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
              <Link href="/analyst" className="type-button mt-12 inline-block px-4">
                + Add an answer from the Analyst
              </Link>
            </div>
            <div className="flex flex-col gap-8 rounded-lg border border-rule p-16">
              <GlyphLine status="good">
                Every number on the page is copied from a query result. The Analyst drafts the wording only.
              </GlyphLine>
              <GlyphLine status="good">The file is made on this device and is not uploaded to download it.</GlyphLine>
            </div>
          </div>

          <article className="reveal split-main flex flex-col gap-32 rounded-card bg-surface p-24 text-ink shadow-raised gutter:p-48">
            <header>
              <p className="type-mono-eyebrow text-ink-muted">REPORT · 16 NOV 2026</p>
              <p className="type-display-title mt-8">Rice prices, Jan–Sep 2025</p>
              <p className="type-nav mt-8 font-normal text-ink-muted">
                Philippines · regular milled rice · 86,204 price records from 312 markets
              </p>
              <div aria-hidden="true" className="mt-16 w-48 border-t-2 border-accent" />
            </header>

            {parts.summary && (
              <PaperSection title="SUMMARY">
                <p className="type-body max-w-measure-prose font-display">
                  The average price of regular milled rice rose 34% between January and September 2025, to
                  ₱64.60 a kilo. The rise was steepest in Nueva Ecija and was not shared evenly: four districts
                  account for most of it.
                </p>
              </PaperSection>
            )}

            {parts.kpis && (
              <PaperSection title="KEY FIGURES">
                <dl className="tile-grid gap-x-12 border-y border-rule">
                  {sampleReportKpis.map((kpi) => (
                    <div key={kpi.label} className="flex flex-col-reverse justify-end gap-4 py-12">
                      <dt className={smallText}>{kpi.label}</dt>
                      <dd className="type-mono-stat tabular-nums">{kpi.figure}</dd>
                    </div>
                  ))}
                </dl>
              </PaperSection>
            )}

            {parts.districts && (
              <PaperSection title="WHERE PRICES ROSE MOST">
                <p className="type-nav mb-12 font-normal text-ink-muted">
                  Price rise by district, January to September 2025
                </p>
                <BarList bars={sampleDistrictRise} />
                <p className={`mt-12 ${smallText}`}>
                  Question asked: “Which district had the steepest price rise?” · 412 rows · 2 districts with
                  under 3 months of data left out
                </p>
              </PaperSection>
            )}

            {parts.commodities && (
              <PaperSection title="WHAT ROSE FASTEST">
                <p className="type-nav mb-12 font-normal text-ink-muted">
                  Price rise by commodity, January to September 2025
                </p>
                <BarList bars={sampleCommodityRise} />
                <p className={`mt-12 ${smallText}`}>Question asked: “Which commodity rose fastest?” · 38 rows</p>
              </PaperSection>
            )}

            {parts.notes && (
              <PaperSection title="DATA NOTES">
                <ul>
                  {sampleReportFixes.map((fix) => (
                    <li
                      key={fix.column}
                      className="type-nav flex flex-wrap gap-x-12 gap-y-4 border-t border-rule py-8 font-normal"
                    >
                      <span className="type-mono-figure w-96 shrink-0 text-ink-muted">{fix.column}</span>
                      <span className="min-w-0 flex-[1_1_var(--sidebar-width)]">{fix.what}</span>
                      <GlyphLine status={fix.open ? "warning" : "good"} className="type-button text-ink-muted">
                        {fix.open ? "Open" : "Fixed"}
                      </GlyphLine>
                    </li>
                  ))}
                </ul>
              </PaperSection>
            )}

            {parts.method && (
              <PaperSection title="HOW THIS WAS WORKED OUT">
                <pre tabIndex={0} className="type-mono-code overflow-x-auto rounded-md border border-rule bg-bg p-16">
                  {sampleReportSql}
                </pre>
                <p className={`mt-8 ${smallText}`}>
                  One of 3 queries behind this report. All ran on the reader’s own device, read-only.
                </p>
              </PaperSection>
            )}

            <footer className="type-mono-eyebrow flex flex-wrap justify-between gap-16 border-t border-rule pt-12 tracking-normal text-ink-muted">
              <span>Made with Colophon</span>
              <span>rice-prices-2025.{format}</span>
            </footer>
          </article>
        </div>
      </Rail>

      <div className="border-t border-rule pt-24">
        <Rail>
          <div className="flex flex-wrap items-center justify-between gap-16">
            <GlyphLine status="warning">
              One data problem is still open and is listed in the report.{" "}
              <Link href="/dataset" className="underline">
                Fix it first
              </Link>
            </GlyphLine>
            <Link href="/dashboard" className="type-button">
              Back to Dashboard
            </Link>
          </div>
        </Rail>
      </div>
    </div>
  );
}
