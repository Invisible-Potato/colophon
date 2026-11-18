"use client";

import { PendingButton } from "@/components/Screen/PendingButton";
import { Button } from "@/components/ui/Button";
import {
  cardBox,
  GlyphLine,
  Rail,
  revealAfter,
  screenStack,
  smallText,
  strongText,
} from "@/components/Screen/parts";

const samples = [
  { name: "Delivery receipt", note: "Printed table, slightly skewed · 6 rows" },
  { name: "Budget page (PDF)", note: "Clean text, ruled columns · 24 rows" },
  { name: "Phone photo of a sign", note: "Hard case, poor light · 3 uncertain cells" },
];

const steps = [
  {
    title: "Straighten and read",
    text: "The page is deskewed, the table found by its ruling and whitespace, then read cell by cell with a confidence for each.",
  },
  {
    title: "Check what it doubted",
    text: "Low-confidence cells are underlined, never corrected quietly. Each one shows its crop and the other readings considered.",
  },
  {
    title: "Use it as a dataset",
    text: "The grid becomes a table on the Dataset page, with your corrections kept so an answer can say which figures were read from a scan.",
  },
];

const ocrNote = "Not connected yet. This arrives with the OCR engine.";

export function Start({ onSample }: { onSample: () => void }) {
  return (
    <div className={screenStack}>
      <Rail label="START">
        <div className="reveal flex flex-wrap items-stretch gap-24">
          <div className="split-main flex flex-col items-center gap-12 rounded-lg border-2 border-dashed border-accent bg-accent-wash-soft px-32 py-48 text-center">
            <svg width="78" height="62" viewBox="0 0 78 62" fill="none" aria-hidden="true">
              <rect x="9" y="7" width="46" height="48" rx="2" strokeWidth="1.6" className="fill-surface-inset stroke-accent" />
              <path d="M18 22h28M18 31h28M18 40h18" strokeWidth="1.6" strokeLinecap="round" className="stroke-ink-muted" />
              <path d="M56 36l8 8 12-14" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="stroke-good" />
            </svg>
            <h1 className="type-display-title">Drop a scan, photo or PDF page</h1>
            <p className="type-nav max-w-measure-prose font-normal text-ink-muted">
              JPG, PNG, HEIC, TIFF or PDF. A phone photo of a printed table is fine. It gets straightened
              first.
            </p>
            <PendingButton variant="primary" size="lg" align="center" note={ocrNote}>
              Choose a file
            </PendingButton>
            <p className="type-mono-figure text-ink-muted">or paste an image</p>
          </div>

          <aside className={`split-side p-24 ${cardBox}`}>
            <h2 className="type-label text-ink-muted">Try it on a sample</h2>
            <ul className="mt-12 flex flex-col gap-8">
              {samples.map((sample) => (
                <li key={sample.name} className="rounded-card border border-rule p-12">
                  <div className="-ml-12">
                    <Button variant="quiet" size="sm" onClick={onSample}>
                      {sample.name}
                    </Button>
                  </div>
                  <p className={`mt-4 ${smallText}`}>{sample.note}</p>
                </li>
              ))}
            </ul>
          </aside>
        </div>
      </Rail>

      <Rail label="THEN">
        <ol className="tile-grid gap-16">
          {steps.map((step, index) => (
            <li
              key={step.title}
              style={revealAfter(index * 90)}
              className="reveal rounded-lg border border-rule bg-surface-inset p-24"
            >
              <h2 className={strongText}>{step.title}</h2>
              <p className={`mt-4 ${smallText}`}>{step.text}</p>
            </li>
          ))}
        </ol>
      </Rail>

      <Rail>
        <div className="flex flex-wrap items-baseline justify-between gap-16 rounded-lg border border-rule px-24 py-16">
          <div className="max-w-measure-prose">
            <GlyphLine status="good">
              Reading happens in a worker on this device. The image is not uploaded and no model is
              called, so the only cost is your own processor.
            </GlyphLine>
          </div>
          <p className="type-mono-figure text-ink-faint">Bytes uploaded: 0</p>
        </div>
      </Rail>
    </div>
  );
}
