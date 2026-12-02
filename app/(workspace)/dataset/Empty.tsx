import Link from "next/link";
import { DropArea, FilePicker } from "@/components/Screen/FileLoading";
import { PendingButton } from "@/components/Screen/PendingButton";
import { LoadSampleButton } from "@/components/Screen/SampleState";
import { compactMuted, GlyphLine, Rail, revealAfter } from "@/components/Screen/parts";
import { BUNDLED_DATASET } from "@/lib/bundled";

const publicDatasets = [
  { kind: "AGRICULTURE", name: BUNDLED_DATASET.title, meta: BUNDLED_DATASET.meta },
  { kind: "HEALTH", name: "Appointment no-shows", meta: "110,527 rows · CSV" },
  { kind: "COMMUNITY", name: "Dengue cases by region", meta: "84,310 rows · CSV" },
];

export function Empty() {
  return (
    <div className="flex flex-col gap-32 gutter:py-8">
      <Rail>
        <h1 className="type-display-title">Start with a dataset.</h1>
        <p className="mt-4 max-w-measure-prose text-ink-muted">
          Open a file of your own, or try one of ours. Either way it is read in this tab.
        </p>
      </Rail>

      <Rail label="YOURS">
        <DropArea className="reveal flex flex-col items-center gap-12 rounded-lg border-2 border-dashed border-accent bg-surface px-24 py-48 text-center shadow-card">
          <svg width="36" height="36" viewBox="0 0 36 36" fill="none" aria-hidden="true" className="text-accent">
            <path
              d="M18 24V8M11 15l7-7 7 7M7 27h22"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <h2 className="type-display-answer font-medium">Drop a file here</h2>
          <p className={compactMuted}>or pick one from your computer</p>
          <FilePicker size="lg">Choose file</FilePicker>
          <p className="type-mono-figure text-ink-faint">
            CSV · TSV · JSON · Parquet · up to [SIZE LIMIT] and [ROW LIMIT]
          </p>
          <GlyphLine status="good">Read in this tab. Your file is not uploaded.</GlyphLine>
        </DropArea>
      </Rail>

      <Rail label="OURS">
        <h2 className="type-label mb-16">Or try a public dataset</h2>
        <ul className="tile-grid gap-16">
          {publicDatasets.map((dataset, index) => (
            <li
              key={dataset.name}
              style={revealAfter(80 * index)}
              className="reveal flex flex-col items-start gap-8 rounded-card border border-rule bg-surface p-24 shadow-card"
            >
              <span className="type-mono-eyebrow text-ink-faint">{dataset.kind}</span>
              <h3 className="type-display-answer font-medium">{dataset.name}</h3>
              <span className="type-mono-figure text-ink-muted">{dataset.meta}</span>
              <span className="mt-4">
                {index === 0 ? <LoadSampleButton /> : <PendingButton>Load this one</PendingButton>}
              </span>
            </li>
          ))}
        </ul>
      </Rail>

      <Rail>
        <div className="type-nav flex flex-wrap gap-24 border-t border-rule pt-24 font-normal text-ink-muted">
          <span>
            Have a scan or a PDF table? <Link href="/ocr" className="underline">Use OCR Center</Link>
          </span>
          <span>
            Data in a database? <Link href="/sources" className="underline">Use Data Sources</Link>
          </span>
          <span>Signed in on a new device? Open the same file again and your fixes re-apply.</span>
        </div>
      </Rail>
    </div>
  );
}
