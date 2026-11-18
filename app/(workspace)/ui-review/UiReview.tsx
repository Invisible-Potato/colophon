"use client";

import { useState, type ReactNode } from "react";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Chip, StatusPill } from "@/components/ui/Chip";
import { Segmented } from "@/components/ui/Segmented";
import { Table, type TableColumn } from "@/components/ui/Table";

type SampleRow = {
  name: string;
  kind: string;
  sample: string;
  missing: string;
  months: number;
  change: string;
};

const rows: readonly SampleRow[] = [
  { name: "sample_a", kind: "VARCHAR", sample: "first value", missing: "0", months: 9, change: "12.0%" },
  { name: "sample_b", kind: "DOUBLE", sample: "1,204.50", missing: "18", months: 7, change: "8.5%" },
  { name: "sample_c", kind: "DATE", sample: "2025-01-31", missing: "3", months: 2, change: "101.2%" },
];

const columns: readonly TableColumn<SampleRow>[] = [
  { key: "name", header: "Column", cell: (row) => row.name, rowHeader: true },
  { key: "kind", header: "Type", cell: (row) => row.kind, tone: "faint" },
  { key: "sample", header: "Sample", cell: (row) => row.sample, tone: "muted" },
  { key: "missing", header: "Missing", cell: (row) => row.missing, align: "right" },
  { key: "months", header: "Months", cell: (row) => row.months, align: "right" },
  { key: "change", header: "Change", cell: (row) => row.change, align: "right" },
];

const aggregates = [
  { value: "sum", label: "Sum" },
  { value: "average", label: "Average" },
  { value: "count", label: "Count" },
] as const;

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-16">
      <h2 className="type-display-answer">{title}</h2>
      {children}
    </section>
  );
}

const row = "flex flex-wrap items-start gap-16";

export function UiReview() {
  const [clicks, setClicks] = useState(0);
  const [selectedChip, setSelectedChip] = useState(false);
  const [aggregate, setAggregate] = useState<(typeof aggregates)[number]["value"]>("sum");

  return (
    <div className="flex flex-col gap-48">
      <header className="flex flex-col gap-8">
        <h1 className="type-display-title">UI review</h1>
        <p className="max-w-measure-prose text-ink-muted">
          Shared components with sample values, for checking only. Nothing here is a real result.
        </p>
      </header>

      <Section title="Buttons">
        <div className={row}>
          <Button variant="primary" onClick={() => setClicks((count) => count + 1)}>
            Run query
          </Button>
          <Button>Undo</Button>
          <Button variant="quiet">Open the Sent panel</Button>
          <Button variant="danger">Clear everything</Button>
          <Button size="sm">Add page</Button>
          <ButtonLink href="/dataset">Go to Dataset</ButtonLink>
          <ButtonLink href="/accuracy" variant="secondary">
            See how often it is right
          </ButtonLink>
        </div>
        <p role="status" className="type-mono-figure text-ink-muted">
          Primary pressed {clicks} times
        </p>
        <Button
          variant="primary"
          disabledReason="Load a dataset before running a query."
          onClick={() => setClicks((count) => count + 1)}
        >
          Run without data
        </Button>
      </Section>

      <Section title="Chips">
        <div className={row}>
          <Chip>Which column has the most gaps?</Chip>
          <Chip selected={selectedChip} onClick={() => setSelectedChip((value) => !value)}>
            Total volume
          </Chip>
        </div>
        <div className={row}>
          <StatusPill status="good">Passed</StatusPill>
          <StatusPill status="warning">2 groups have few rows</StatusPill>
          <StatusPill status="serious">Repaired</StatusPill>
          <StatusPill status="critical">Failed</StatusPill>
        </div>
      </Section>

      <Section title="Segmented control">
        <Segmented
          label="How values are combined"
          options={aggregates}
          value={aggregate}
          onChange={setAggregate}
        />
        <p className="type-mono-figure text-ink-muted">Selected: {aggregate}</p>
      </Section>

      <Section title="Table">
        <Table
          label="Sample columns"
          columns={columns}
          rows={rows}
          rowKey={(item) => item.name}
          isRowCurrent={(item) => item.name === "sample_b"}
        />
        <Table
          label="Empty sample"
          columns={columns}
          rows={[]}
          rowKey={(item) => item.name}
          emptyMessage="No rows match this filter."
        />
      </Section>
    </div>
  );
}
