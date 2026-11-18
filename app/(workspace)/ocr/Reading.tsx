"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { OcrGrid } from "@/components/OcrGrid/OcrGrid";
import { PendingButton } from "@/components/Screen/PendingButton";
import { cardBox, compactMuted, GlyphLine, Rail, smallText, strongText } from "@/components/Screen/parts";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { Segmented } from "@/components/ui/Segmented";
import { ocrColumns, ocrDoubts, ocrFacts, ocrRows, scanHeaders, scanLines } from "@/lib/sample/ocr";
import { color } from "@/lib/tokens";

// A scan is a photograph of paper, so it stays paper-coloured in both themes.
const paper = color.light.surface;
const paperInk = color.light.ink;
const paperMuted = color.light["ink-muted"];
const paperLine = color.light["rule-strong"];
const pendingNote = "Not connected yet. This arrives with the OCR engine.";

function ScanPreview() {
  return (
    <svg
      viewBox="0 0 300 300"
      role="img"
      aria-label="Scanned delivery receipt, slightly skewed"
      className="block w-full rounded-sm bg-surface-sunk"
    >
      <g transform="rotate(-1.4 150 150)">
        <rect x="16" y="10" width="268" height="280" fill={paper} stroke={paperLine} />
        <text x="36" y="46" fontSize="15" fill={paperInk} className="font-display">
          SAN JOSE TRADING
        </text>
        <text x="36" y="64" fontSize="9" fill={paperMuted} className="font-display">
          DELIVERY RECEIPT No. 4471
        </text>
        <line x1="36" y1="76" x2="264" y2="76" stroke={paperLine} />
        <g fontSize="8" fill={paperMuted} className="font-mono">
          {scanHeaders.map((header) => (
            <text key={header.text} x={header.x} y="92">
              {header.text}
            </text>
          ))}
        </g>
        <line x1="36" y1="98" x2="264" y2="98" stroke={paperLine} />
        <g fontSize="8.5" fill={paperInk} className="font-mono">
          {scanLines.map((line, row) =>
            line.map((value, column) => (
              <text key={`${row}-${column}`} x={scanHeaders[column].x} y={114 + row * 18}>
                {value}
              </text>
            )),
          )}
        </g>
        <line x1="36" y1="214" x2="264" y2="214" stroke={paperLine} />
        <g fontSize="8.5" fill={paperInk} className="font-mono">
          <text x="198" y="230">TOTAL</text>
          <text x="236" y="230">11,936.00</text>
        </g>
      </g>
      <rect x="193" y="157" width="34" height="14" fill="none" strokeWidth="2" className="stroke-warning" />
    </svg>
  );
}

export function Reading({ onBack }: { onBack: () => void }) {
  const [onlyDoubts, setOnlyDoubts] = useState("all");
  const [selected, setSelected] = useState("3-3");
  const [resolved, setResolved] = useState<ReadonlySet<string>>(new Set());
  const [overrides, setOverrides] = useState<Record<string, string>>({});

  const open = ocrDoubts.filter((doubt) => !resolved.has(doubt.id));
  const uncertain = useMemo(() => new Set(open.map((doubt) => doubt.id)), [open]);
  const doubt = ocrDoubts.find((item) => item.id === selected);

  const allRows = ocrRows.map((cells, index) => ({
    index,
    cells: cells.map((value, column) => overrides[`${index}-${column}`] ?? value),
  }));
  const rows =
    onlyDoubts === "doubts"
      ? allRows.filter((row) => open.some((item) => item.row === row.index))
      : allRows;

  const goToNext = (excluded?: string) => {
    const candidates = open.filter((item) => item.id !== excluded);
    if (candidates.length === 0) return;
    const position = ocrDoubts.findIndex((item) => item.id === selected);
    const next =
      [...ocrDoubts.slice(position + 1), ...ocrDoubts.slice(0, position + 1)].find((item) =>
        candidates.includes(item),
      ) ?? candidates[0];
    setSelected(next.id);
  };

  const currentValue = doubt ? allRows[doubt.row].cells[doubt.column] : "";

  return (
    <div className="flex flex-col gap-32">
      <Rail>
        <div className="flex flex-wrap items-end justify-between gap-16">
          <div>
            <h1 className="type-display-title">receipt-4471.jpg</h1>
            <p className={`mt-4 ${compactMuted}`}>
              Sample scan · 1 page · 6 rows × 5 columns found · {open.length}{" "}
              {open.length === 1 ? "cell" : "cells"} uncertain
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-12">
            <Button variant="quiet" onClick={onBack}>
              Back to start
            </Button>
            <Segmented
              label="Which cells to show"
              options={[
                { value: "all", label: "All cells" },
                { value: "doubts", label: `Needs checking ${open.length}` },
              ]}
              value={onlyDoubts}
              onChange={setOnlyDoubts}
            />
            <ButtonLink href="/dataset">Use as dataset</ButtonLink>
          </div>
        </div>
      </Rail>

      <Rail label="READ">
        <div className="flex flex-wrap items-start gap-24">
          <div className="split-side flex flex-col gap-16">
            <section className={`p-12 ${cardBox}`}>
              <div className="flex items-baseline justify-between gap-8 pb-8">
                <h2 className="type-label text-ink-muted">The page</h2>
                <span className="type-mono-figure text-ink-muted">1 of 1</span>
              </div>
              <ScanPreview />
              <div className="mt-12 flex flex-wrap gap-8">
                {["Straighten", "Read again", "Add page"].map((action) => (
                  <PendingButton key={action} size="sm" note={pendingNote}>
                    {action}
                  </PendingButton>
                ))}
              </div>
            </section>
            <section className={`p-16 ${cardBox}`}>
              <h2 className="type-label text-ink-muted">How it is read</h2>
              <dl className="mt-8 flex flex-col gap-8">
                {ocrFacts.map((fact) => (
                  <div key={fact.label} className="flex items-baseline justify-between gap-12">
                    <dt className={smallText}>{fact.label}</dt>
                    <dd className="type-mono-figure text-right">{fact.value}</dd>
                  </div>
                ))}
              </dl>
            </section>
          </div>

          <div className="split-main flex flex-col gap-16">
            <section className={`overflow-hidden ${cardBox}`}>
              <div className="flex flex-wrap items-baseline justify-between gap-12 border-b border-rule px-16 py-12">
                <h2 className="type-button">
                  {onlyDoubts === "doubts" ? "Rows that need checking" : "What the engine read: 6 rows"}
                </h2>
                <p className={smallText}>Select a cell. Underlined cells are the engine’s own doubt.</p>
              </div>
              <OcrGrid rows={rows} selected={selected} uncertain={uncertain} onSelect={setSelected} />
              <div className="flex flex-wrap items-center justify-between gap-12 border-t border-rule bg-surface-inset px-16 py-8">
                <GlyphLine status={open.length ? "warning" : "good"}>
                  {open.length
                    ? `${open.length} ${open.length === 1 ? "cell is" : "cells are"} marked. Nothing is corrected silently.`
                    : "Every marked cell has been checked."}
                </GlyphLine>
                <Button size="sm" onClick={() => setResolved(new Set(ocrDoubts.map((item) => item.id)))}>
                  Accept all readings
                </Button>
              </div>
            </section>

            <section aria-label="Selected cell" className="flex flex-wrap items-start gap-16 rounded-lg border border-rule bg-surface-inset p-16">
              <div>
                <p className="type-mono-eyebrow text-ink-muted">WHAT THE SCAN SHOWS</p>
                <svg
                  viewBox="0 0 160 46"
                  width="160"
                  height="46"
                  role="img"
                  aria-label={doubt ? `Enlarged crop showing ${doubt.crop}` : "No uncertain cell selected"}
                  className="mt-8 block rounded-sm"
                  style={{ background: paper }}
                >
                  <text x="12" y="31" fontSize="20" fill={paperInk} className="font-mono">
                    {doubt?.crop ?? "—"}
                  </text>
                  <rect x="0.75" y="0.75" width="158.5" height="44.5" fill="none" strokeWidth="1.5" className="stroke-warning" />
                </svg>
              </div>
              <div className="min-w-0 flex-[1_1_var(--sidebar-width)]">
                {doubt ? (
                  <>
                    <h2 className={strongText}>
                      Row {doubt.row + 1} · {ocrColumns[doubt.column].label} · read as {currentValue} (
                      {doubt.confidence}% sure)
                    </h2>
                    <p className={`mt-4 ${smallText}`}>{doubt.why}</p>
                    <div className="mt-12 flex flex-wrap items-center gap-8">
                      {doubt.readings.map((reading) => (
                        <Chip
                          key={reading.value}
                          selected={currentValue === reading.value}
                          onClick={() => setOverrides((all) => ({ ...all, [doubt.id]: reading.value }))}
                        >
                          {reading.value} · {reading.confidence}
                        </Chip>
                      ))}
                    </div>
                    <div className="mt-12 flex flex-wrap gap-8">
                      <Button
                        variant="primary"
                        onClick={() => {
                          setResolved((all) => new Set(all).add(doubt.id));
                          goToNext(doubt.id);
                        }}
                      >
                        Keep this reading
                      </Button>
                      <Button onClick={() => goToNext(doubt.id)}>Next uncertain cell</Button>
                    </div>
                  </>
                ) : (
                  <>
                    <h2 className={strongText}>Select a marked cell</h2>
                    <p className={`mt-4 ${smallText}`}>
                      The underlined cells each have a crop, a confidence and the other readings the engine
                      considered.
                    </p>
                  </>
                )}
              </div>
            </section>

            <section className="flex flex-wrap items-baseline justify-between gap-16 rounded-lg border border-rule p-16">
              <div className="min-w-0 flex-[1_1_var(--sidebar-width)]">
                <h2 className="type-button">What happens when you use this as a dataset</h2>
                <p className={`mt-4 max-w-measure-prose ${smallText}`}>
                  It arrives on the Dataset page like any file, profiled, with the same cleaning step. Cells
                  you corrected are kept as corrections, so an answer built on them can say so.
                </p>
              </div>
              <Link href="/dataset" className="type-button">
                Open the Dataset page
              </Link>
            </section>
          </div>
        </div>
      </Rail>

      <div className="border-t border-rule pt-24">
        <Rail>
          <div className="flex flex-wrap items-center justify-between gap-16">
            <div className="max-w-measure-prose">
              <GlyphLine status="good">
                The image is read on this device, in a background worker. It is not uploaded, and this page
                does not call the model.
              </GlyphLine>
            </div>
            <Link href="/accuracy" className="type-button">
              How often is this right?
            </Link>
          </div>
        </Rail>
      </div>
    </div>
  );
}
