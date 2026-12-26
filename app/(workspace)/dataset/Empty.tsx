import { DropArea, FilePicker } from "@/components/Screen/FileLoading";
import { LoadSampleButton } from "@/components/Screen/SampleState";
import { compactMuted, GlyphLine, Rail } from "@/components/Screen/parts";
import { BUNDLED_DATASET } from "@/lib/bundled";
import { rowLimitLabel, sizeLimitLabel } from "@/lib/limits";

export function Empty() {
  return (
    <div className="flex flex-col gap-32 gutter:py-8">
      <Rail>
        <h1 className="type-display-title">Start with a dataset.</h1>
        <p className="mt-4 max-w-measure-prose text-ink-muted">
          Open a file of your own, or try ours. Either way it is read in this tab.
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
            CSV · TSV · JSON · Parquet · up to {sizeLimitLabel} and {rowLimitLabel}
          </p>
          <GlyphLine status="good">Read in this tab. Your file is not uploaded.</GlyphLine>
        </DropArea>
      </Rail>

      <Rail label="OURS">
        <h2 className="type-label mb-16">Or try a public dataset</h2>
        <div className="reveal flex flex-col items-start gap-8 rounded-card border border-rule bg-surface p-24 shadow-card">
          <span className="type-mono-eyebrow text-ink-faint">AGRICULTURE</span>
          <h3 className="type-display-answer font-medium">{BUNDLED_DATASET.title}</h3>
          <span className="type-mono-figure text-ink-muted">{BUNDLED_DATASET.meta}</span>
          <span className="mt-4">
            <LoadSampleButton />
          </span>
        </div>
      </Rail>

      <Rail>
        <p className="type-nav border-t border-rule pt-24 font-normal text-ink-muted">
          Opened this file here before? Open it again and your fixes re-apply.
        </p>
      </Rail>
    </div>
  );
}
