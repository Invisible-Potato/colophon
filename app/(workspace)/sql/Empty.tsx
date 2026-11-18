import {
  EmptyRows,
  faintText,
  GlyphLine,
  NoDataBanner,
  Rail,
  revealAfter,
  screenStack,
  slotBox,
  strongText,
} from "@/components/Screen/parts";
import type { StatusKind } from "@/lib/status";

const guardRules: { status: StatusKind; text: string }[] = [
  { status: "good", text: "One SELECT, or a WITH that ends in one. Joins, grouping, window functions and dates all work." },
  { status: "critical", text: "Anything that writes: INSERT, UPDATE, DELETE, CREATE, DROP, ATTACH, COPY." },
  { status: "critical", text: "More than one statement in a run, so nothing can be smuggled in behind a semicolon." },
  { status: "critical", text: "Reading the file system or the network from inside a query." },
];

const editorLines = ["select * from your_table", "-- the editor turns on once a file is loaded"];

export function Empty() {
  return (
    <div className={screenStack}>
      <NoDataBanner title="No tables to query.">
        Load a file and it becomes a table called <span className="type-mono-code text-ink">prices</span>, or
        whatever you name it, ready to query here.
      </NoDataBanner>

      <Rail label="QUERY">
        <div className="flex flex-wrap items-stretch gap-24">
          <aside style={revealAfter(120)} className={`reveal split-side p-16 ${slotBox}`}>
            <h2 className="type-label text-ink-muted">Tables you can query</h2>
            <p className={`mt-8 mb-16 ${faintText}`}>
              None. Each file you load appears here with its columns and their types.
            </p>
            <EmptyRows count={3} />
          </aside>

          <div style={revealAfter(200)} className="reveal split-main flex flex-col gap-16">
            <div className="overflow-hidden rounded-lg border border-dashed border-rule-strong">
              <div className="flex flex-wrap items-center justify-between gap-12 border-b border-dashed border-rule-strong px-16 py-12">
                <span className="type-mono-figure text-ink-faint">untitled.sql</span>
                <span className="type-button rounded-sm bg-accent-wash-soft px-16 py-8 font-semibold text-ink-muted">
                  Run
                </span>
              </div>
              <ol className="type-mono-code flex min-h-[calc(var(--space-96)*1.5)] flex-col gap-4 bg-surface-inset p-16">
                {editorLines.map((line, index) => (
                  <li key={line} className="grid grid-cols-[var(--space-32)_minmax(0,1fr)] gap-12">
                    <span aria-hidden="true" className="text-right text-ink-faint">
                      {index + 1}
                    </span>
                    <span className="text-ink-faint">{line}</span>
                  </li>
                ))}
              </ol>
            </div>

            <div className="rounded-lg border border-rule bg-surface-inset p-24">
              <h2 className={strongText}>What this console will and will not run</h2>
              <div className="mt-12 flex flex-col gap-8">
                {guardRules.map((rule) => (
                  <GlyphLine key={rule.text} status={rule.status} className="type-nav font-normal text-ink-muted">
                    <span className="sr-only">{rule.status === "good" ? "Allowed: " : "Refused: "}</span>
                    {rule.text}
                  </GlyphLine>
                ))}
              </div>
              <p className={`mt-12 border-t border-rule pt-12 ${faintText}`}>
                The guard reads the parsed statement, not the text, and it is the same one every query
                the Analyst writes has to pass.
              </p>
            </div>
          </div>
        </div>
      </Rail>
    </div>
  );
}
