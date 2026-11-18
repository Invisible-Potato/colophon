"use client";

import Link from "next/link";
import { useState } from "react";
import { PivotGrid, type PivotSelection } from "@/components/PivotGrid/PivotGrid";
import { PendingButton } from "@/components/Screen/PendingButton";
import { cardBox, compactMuted, GlyphLine, Rail, smallText, strongText } from "@/components/Screen/parts";
import { Segmented } from "@/components/ui/Segmented";
import { Table, type TableColumn } from "@/components/ui/Table";
import {
  aggregateNames,
  pivotCell,
  pivotCellRows,
  pivotDistricts,
  pivotDrillRows,
  pivotFields,
  pivotQuarters,
  type Aggregate,
  type PivotRow,
} from "@/lib/sample/pivot";

const aggregates: readonly { value: Aggregate; label: string }[] = [
  { value: "sum", label: "Sum" },
  { value: "avg", label: "Average" },
  { value: "count", label: "Count" },
];

const drillColumns: readonly TableColumn<PivotRow>[] = [
  { key: "date", header: "price_dt", cell: (row) => row.date },
  { key: "market", header: "market", cell: (row) => row.market },
  { key: "price", header: "price", cell: (row) => row.price, align: "right" },
  { key: "unit", header: "unit", cell: (row) => row.unit, tone: "muted" },
];

export function Loaded() {
  const [aggregate, setAggregate] = useState<Aggregate>("avg");
  const [selection, setSelection] = useState<PivotSelection>({ row: 0, column: 2 });
  const name = aggregateNames[aggregate];
  const rowCount = pivotCellRows(selection.row, selection.column);

  const zones = [
    { name: "Filters", hint: "1", chip: "commodity = Rice, regular", active: false },
    { name: "Columns", hint: "by quarter", chip: "price_dt", active: false },
    { name: "Rows", hint: "5 shown", chip: "district", active: false },
    { name: "Values", hint: name, chip: `price · ${name}`, active: true },
  ];

  return (
    <div className="flex flex-col gap-32">
      <Rail>
        <div className="flex flex-wrap items-end justify-between gap-16">
          <div>
            <h1 className="type-display-title">Price by district and quarter</h1>
            <p className={`mt-4 ${compactMuted}`}>
              wfp_food_prices.parquet · 86,204 rows in scope · computed in 240 ms
            </p>
          </div>
          <div className="flex flex-wrap items-start gap-12">
            <Segmented
              label="How values are combined"
              options={aggregates}
              value={aggregate}
              onChange={setAggregate}
            />
            <PendingButton note="Export arrives with the data engine.">Export CSV</PendingButton>
          </div>
        </div>
      </Rail>

      <Rail label="BUILD">
        <div className="flex flex-wrap items-start gap-24">
          <div className="split-side flex flex-col gap-16">
            <section className={`p-16 ${cardBox}`}>
              <h2 className="type-label px-4 pb-8 text-ink-muted">Columns in this file</h2>
              <ul className="flex flex-col gap-4">
                {pivotFields.map((field) => (
                  <li
                    key={field.name}
                    className={`flex items-center gap-8 rounded-md border border-rule px-8 py-4 ${field.used ? "bg-accent-wash-soft" : ""}`}
                  >
                    <span aria-hidden="true" className="type-mono-figure w-16 text-center text-ink-muted">
                      {field.kind}
                    </span>
                    <span className="type-nav min-w-0 flex-1 font-normal">{field.name}</span>
                    {field.used && <span className="type-label font-normal text-ink-muted">in use</span>}
                  </li>
                ))}
              </ul>
              <p className={`mt-12 border-t border-rule pt-12 ${smallText}`}>
                Drag a column into a box below. # is a number, A text, ◷ a date.
              </p>
            </section>

            <section aria-label="Pivot layout" className={`flex flex-col gap-12 p-16 ${cardBox}`}>
              {zones.map((zone) => (
                <div key={zone.name}>
                  <div className="mb-4 flex items-baseline justify-between gap-8">
                    <span className="type-label text-ink-muted">{zone.name}</span>
                    <span className="type-mono-figure text-ink-muted">{zone.hint}</span>
                  </div>
                  <div
                    className={`flex min-h-target-min items-center rounded-md border border-dashed p-4 ${zone.active ? "border-accent bg-accent-wash-soft" : "border-rule-strong bg-surface-inset"}`}
                  >
                    <span className="type-label rounded-sm border border-rule-strong bg-accent-wash px-8 py-4 font-normal">
                      {zone.chip}
                    </span>
                  </div>
                </div>
              ))}
            </section>
          </div>

          <div className="split-main flex flex-col gap-16">
            <section className={`overflow-hidden ${cardBox}`}>
              <div className="flex flex-wrap items-baseline justify-between gap-12 border-b border-rule px-16 py-12">
                <h2 className="type-button">{name} of price, by district and quarter</h2>
                <span className="type-mono-figure text-ink-muted">6 rows × 4 quarters</span>
              </div>
              <PivotGrid aggregate={aggregate} selection={selection} onSelect={setSelection} />
            </section>

            <section className="flex flex-col gap-12 rounded-lg border border-rule bg-surface-inset p-16">
              <div className="flex flex-wrap items-baseline justify-between gap-12">
                <div>
                  <h2 className={strongText}>
                    {pivotDistricts[selection.row]} × {pivotQuarters[selection.column]}
                  </h2>
                  <p className={`mt-4 ${smallText}`}>
                    {name} of price = {pivotCell(aggregate, selection.row, selection.column)} · computed from{" "}
                    {rowCount} rows
                  </p>
                </div>
                <div className="flex flex-wrap gap-12">
                  <Link href="/analyst" className="type-button">
                    Ask about this cell
                  </Link>
                  <Link href="/dashboard" className="type-button">
                    Pin to Dashboard
                  </Link>
                </div>
              </div>
              <Table
                label="Rows behind the selected cell"
                columns={drillColumns}
                rows={pivotDrillRows}
                rowKey={(row) => `${row.date}-${row.market}`}
              />
              <div className="flex flex-wrap items-baseline justify-between gap-12">
                <span className="type-mono-figure text-ink-muted">First 4 of {rowCount} rows behind this cell</span>
                <Link href="/analyst" className="type-button">
                  See all rows
                </Link>
              </div>
            </section>
          </div>
        </div>
      </Rail>

      <div className="border-t border-rule pt-24">
        <Rail>
          <div className="flex flex-wrap items-center justify-between gap-16">
            <div className="max-w-measure-prose">
              <GlyphLine status="good">
                A pivot is computed on this device. This page never calls the model, so not even your column
                names are sent. Figures use the 3 fixes made on the{" "}
                <Link href="/dataset" className="underline">
                  Dataset page
                </Link>
                .
              </GlyphLine>
            </div>
            <Link href="/analyst" className="type-button">
              Ask a question instead
            </Link>
          </div>
        </Rail>
      </div>
    </div>
  );
}
