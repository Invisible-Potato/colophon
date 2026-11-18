import {
  EmptyRows,
  faintText,
  NoDataBanner,
  Rail,
  revealAfter,
  screenStack,
  slotBox,
  smallText,
  strongText,
} from "@/components/Screen/parts";

const reportParts = [
  { name: "Summary", from: "Drafted from the answers you keep" },
  { name: "Key figures", from: "From the Dashboard, once data is loaded" },
  { name: "Charts", from: "Each chart you pin in the Analyst" },
  { name: "Data notes", from: "Every fix made on the Dataset page" },
  { name: "How this was worked out", from: "The queries behind each number" },
];

export function Empty() {
  return (
    <div className={screenStack}>
      <NoDataBanner title="No report yet.">
        A report is put together from your data and the answers you keep. Load a file to start one.
      </NoDataBanner>

      <Rail label="BUILD">
        <div className="flex flex-wrap items-start gap-24">
          <aside style={revealAfter(120)} className={`reveal split-side p-24 ${slotBox}`}>
            <h2 className="type-label text-ink-muted">What goes in</h2>
            <p className={`mt-8 mb-16 ${faintText}`}>
              Nothing to choose from yet. Each part appears here as you make it, and you tick the ones
              to include.
            </p>
            <EmptyRows count={3} />
          </aside>

          <div
            style={revealAfter(200)}
            className="reveal split-main flex flex-col gap-12 rounded-card border border-dashed border-rule-strong bg-surface-inset p-24 gutter:p-48"
          >
            <p className="type-mono-eyebrow text-ink-faint">BLANK REPORT</p>
            <h2 className="type-display-title text-ink-faint">Untitled report</h2>
            <div aria-hidden="true" className="mb-8 h-px w-48 border-t-2 border-rule-strong" />
            <ul className="flex flex-col gap-12">
              {reportParts.map((part, index) => (
                <li
                  key={part.name}
                  style={revealAfter(260 + index * 60)}
                  className="reveal flex flex-wrap items-baseline justify-between gap-x-16 gap-y-4 rounded-card border border-dashed border-rule-strong p-16"
                >
                  <span className={strongText}>{part.name}</span>
                  <span className={smallText}>{part.from}</span>
                </li>
              ))}
            </ul>
            <p className="type-mono-figure mt-8 text-ink-faint">
              Downloads as PDF, Word or Markdown, made on this device
            </p>
          </div>
        </div>
      </Rail>
    </div>
  );
}
