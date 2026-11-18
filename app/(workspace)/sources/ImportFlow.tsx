"use client";

import Link from "next/link";
import { useState } from "react";
import { PendingButton } from "@/components/Screen/PendingButton";
import { cardBox, compactMuted, GlyphLine, Rail, smallText, strongText } from "@/components/Screen/parts";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Segmented } from "@/components/ui/Segmented";
import { Table, type TableColumn } from "@/components/ui/Table";
import {
  exampleConnectionFields,
  exampleConnections,
  exampleReceipt,
  exampleTables,
  importStages,
  relayAdvice,
  type ExampleTable,
  type ImportStage,
} from "@/lib/sample/sources";
import { RelayNotice } from "./RelayNotice";

const stageOptions = (Object.keys(importStages) as ImportStage[]).map((value) => ({
  value,
  label: importStages[value].label,
}));

const relayNote = "Not connected yet. The relay is built after its security review.";
const receiptTone = { ink: "text-ink", serious: "text-serious", good: "text-good" };

export function ImportFlow({ onBack }: { onBack: () => void }) {
  const [stage, setStage] = useState<ImportStage>("connect");
  const [acknowledged, setAcknowledged] = useState(false);
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set(["prices"]));

  const tableColumns: readonly TableColumn<ExampleTable>[] = [
    { key: "name", header: "Table", cell: (row) => row.name, rowHeader: true },
    { key: "rows", header: "Rows", cell: (row) => row.rows, align: "right", tone: "muted" },
    { key: "size", header: "Size", cell: (row) => row.size, align: "right", tone: "muted" },
    {
      key: "action",
      header: "Import",
      align: "right",
      cell: (row) => {
        const selected = chosen.has(row.name);
        return (
          <Button
            size="sm"
            variant={selected ? "primary" : "secondary"}
            aria-pressed={selected}
            onClick={() =>
              setChosen((all) => {
                const next = new Set(all);
                if (selected) next.delete(row.name);
                else next.add(row.name);
                return next;
              })
            }
          >
            {selected ? "Selected" : "Add"} <span className="sr-only">{row.name}</span>
          </Button>
        );
      },
    },
  ];

  return (
    <div className="flex flex-col gap-32">
      <h1 className="sr-only">Data Sources import</h1>
      <RelayNotice />

      <Rail>
        <div className="flex flex-wrap items-end justify-between gap-16">
          <div>
            <h2 className="type-display-title">{importStages[stage].title}</h2>
            <p className={`mt-4 ${compactMuted}`}>{importStages[stage].note}</p>
          </div>
          <Segmented label="Import stage" options={stageOptions} value={stage} onChange={setStage} />
        </div>
        <div className="mt-12 flex flex-wrap items-center justify-between gap-12 rounded-md border border-rule-strong bg-surface px-16 py-8">
          <GlyphLine status="warning" className="type-nav font-normal text-ink-muted">
            <strong className="font-semibold text-ink">Example walk-through.</strong> No connection is made and
            nothing you do here is sent.
          </GlyphLine>
          <Button variant="quiet" size="sm" onClick={onBack}>
            Back to start
          </Button>
        </div>
      </Rail>

      <Rail label="IMPORT">
        <div className="flex flex-wrap items-start gap-24">
          <div className="split-side flex flex-col gap-16">
            <section className={`p-16 ${cardBox}`}>
              <h2 className="type-label px-4 pb-8 text-ink-muted">Saved connections</h2>
              <ul className="flex flex-col gap-4">
                {exampleConnections.map((connection) => (
                  <li
                    key={connection.name}
                    className={`rounded-md border border-rule p-12 ${connection.active ? "bg-accent-wash-soft" : ""}`}
                  >
                    <p className="flex items-baseline gap-8">
                      <span aria-hidden="true" className="type-mono-figure text-ink-muted">
                        {connection.kind}
                      </span>
                      <span className="type-nav font-normal">{connection.name}</span>
                    </p>
                    <p className="type-mono-figure mt-4 break-words text-ink-muted">{connection.host}</p>
                  </li>
                ))}
              </ul>
              <p className={`mt-12 border-t border-rule pt-12 ${smallText}`}>
                A saved connection keeps the host and user. <span className="text-ink">The password is never
                saved.</span> You type it each time, and it is held for the one import.
              </p>
            </section>
            <section className="rounded-lg border border-rule p-16">
              <h2 className="type-label text-ink-muted">Before you connect</h2>
              <div className="mt-8 flex flex-col gap-8">
                {relayAdvice.map((advice) => (
                  <GlyphLine key={advice.text} status={advice.status}>
                    {advice.text}
                  </GlyphLine>
                ))}
              </div>
            </section>
          </div>

          <div className="split-main flex flex-col gap-16">
            {stage === "connect" && (
              <section className={`p-24 ${cardBox}`}>
                <dl className="tile-grid gap-16">
                  {exampleConnectionFields.map((field) => (
                    <div key={field.label}>
                      <dt className="type-label text-ink-muted">{field.label}</dt>
                      <dd className="type-mono-code mt-4 rounded-sm border border-rule bg-surface-sunk px-12 py-8 break-words">
                        {field.value}
                      </dd>
                    </div>
                  ))}
                </dl>
                <label className="type-nav mt-16 flex max-w-measure-prose cursor-pointer items-start gap-12 font-normal">
                  <input
                    type="checkbox"
                    checked={acknowledged}
                    onChange={(event) => setAcknowledged(event.target.checked)}
                    className="mt-4 size-16 shrink-0 accent-accent"
                  />
                  I understand that the rows this import returns, and the credentials above, pass through
                  Colophon’s server on the way to this tab.
                </label>
                <div className="mt-16 flex flex-wrap items-start gap-12">
                  <Button
                    variant="primary"
                    size="lg"
                    disabledReason={acknowledged ? undefined : "Tick the box above to continue."}
                    onClick={() => setStage("choose")}
                  >
                    Connect and list tables
                  </Button>
                  <PendingButton note={relayNote}>Test only</PendingButton>
                  <span className="type-mono-figure py-8 text-ink-muted">
                    TLS required · read-only user enforced
                  </span>
                </div>
              </section>
            )}

            {stage === "choose" && (
              <>
                <section className={`overflow-hidden ${cardBox}`}>
                  <div className="flex flex-wrap items-baseline justify-between gap-12 px-16 py-12">
                    <h2 className="type-button">agri_prices · public</h2>
                    <span className="type-mono-figure text-ink-muted">4 tables readable by this user</span>
                  </div>
                  <Table
                    label="Tables this user can read"
                    columns={tableColumns}
                    rows={exampleTables}
                    rowKey={(row) => row.name}
                  />
                  <div className="flex flex-wrap items-center justify-between gap-16 border-t border-rule bg-surface-inset px-16 py-12">
                    <p className={`flex flex-wrap items-center gap-8 ${smallText}`}>
                      Bring at most
                      <span className="type-mono-figure rounded-sm border border-rule bg-surface-sunk px-8 py-4 text-ink">
                        500,000 rows
                      </span>
                      · newest first
                    </p>
                    <Button
                      variant="primary"
                      disabledReason={chosen.size ? undefined : "Choose at least one table."}
                      onClick={() => setStage("imported")}
                    >
                      Import {[...chosen].join(", ")}
                    </Button>
                  </div>
                </section>
                <p className={`rounded-lg border border-rule p-16 ${smallText}`}>
                  The import runs{" "}
                  <span className="type-mono-figure break-words text-ink">
                    SELECT * FROM prices ORDER BY price_dt DESC LIMIT 500000
                  </span>
                  , one read-only statement through the same guard as everything else. Nothing is written to
                  your database, and the table list came from the catalogue, not a scan of your data.
                </p>
              </>
            )}

            {stage === "imported" && (
              <>
                <section className={`p-24 ${cardBox}`}>
                  <GlyphLine status="good" className={strongText}>
                    prices is now a table in this tab
                  </GlyphLine>
                  <p className="type-nav mt-4 max-w-measure-prose font-normal text-ink-muted">
                    The relay is finished. From here it behaves exactly like a file you opened: every query,
                    pivot and answer runs on this device, and the database is not contacted again.
                  </p>
                  <dl className="tile-grid mt-16 gap-px overflow-hidden rounded-card border border-rule bg-rule">
                    {exampleReceipt.map((item) => (
                      <div key={item.label} className="bg-surface-inset p-16">
                        <dt className={smallText}>{item.label}</dt>
                        <dd className={`type-mono-code mt-4 ${receiptTone[item.tone]}`}>{item.value}</dd>
                      </div>
                    ))}
                  </dl>
                  <div className="mt-16 flex flex-wrap items-start gap-12">
                    <ButtonLink href="/dataset" size="lg">
                      Open it on the Dataset page
                    </ButtonLink>
                    <Button onClick={() => setStage("choose")}>Import another table</Button>
                    <Button variant="danger" onClick={onBack}>
                      Forget this connection
                    </Button>
                  </div>
                </section>
                <section className="rounded-lg border border-rule p-16">
                  <h2 className="type-button">What our server kept</h2>
                  <p className={`mt-8 max-w-measure-prose ${smallText}`}>
                    Nothing. The relay holds the credentials and the rows in memory for the length of the
                    import and writes neither to disk nor to a log. What is logged is the shape of the
                    request: when, which kind of database, how many rows and how long it took, and never a
                    value from your data. An answer built on this table says it came from a database import.
                  </p>
                </section>
              </>
            )}
          </div>
        </div>
      </Rail>

      <div className="border-t border-rule pt-24">
        <Rail>
          <div className="flex flex-wrap items-center justify-between gap-16">
            <div className="max-w-measure-prose">
              <GlyphLine status="serious" glyph="→">
                The claim in full: <span className="text-ink">files you open are read on this device; a database
                import passes through our server.</span> The product says each where it applies.
              </GlyphLine>
            </div>
            <Link href="/settings" className="type-button">
              See Settings
            </Link>
          </div>
        </Rail>
      </div>
    </div>
  );
}
