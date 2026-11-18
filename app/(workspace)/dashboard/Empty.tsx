import {
  faintText,
  NoDataBanner,
  Rail,
  revealAfter,
  screenStack,
  slotBox,
  smallText,
  strongText,
} from "@/components/Screen/parts";

const keyFigures = [
  "The main number, e.g. an average or total",
  "How complete the data is",
  "How many groups it covers",
  "How many records are in view",
];

const chartSlot = `reveal flex min-h-[calc(var(--space-96)*2.5)] flex-col items-center justify-center gap-8 p-24 text-center text-rule-strong ${slotBox}`;

export function Empty() {
  return (
    <div className={screenStack}>
      <NoDataBanner title="No data yet.">
        This page builds itself from whatever you load. Below is what it will hold.
      </NoDataBanner>

      <Rail label="KEY">
        <ul className="tile-grid gap-16">
          {keyFigures.map((hint, index) => (
            <li key={hint} style={revealAfter(index * 70)} className={`reveal p-24 ${slotBox}`}>
              <p className="type-label text-ink-muted">Key figure</p>
              <p aria-hidden="true" className="type-mono-stat mt-8 text-ink-faint">
                —
              </p>
              <p className={`mt-4 ${faintText}`}>{hint}</p>
            </li>
          ))}
        </ul>
      </Rail>

      <Rail label="AUTO">
        <div className="flex flex-wrap gap-16">
          <div
            style={revealAfter(240)}
            className={`flex-[3_1_var(--sidebar-width)] ${chartSlot}`}
          >
            <svg width="120" height="44" viewBox="0 0 120 44" fill="none" aria-hidden="true">
              <path
                d="M2 40 L26 32 L50 34 L74 18 L98 14 L118 4"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeDasharray="4 5"
              />
            </svg>
            <h2 className={`${strongText} text-ink`}>A chart over time</h2>
            <p className={smallText}>Appears when your data has a date column and a number to follow.</p>
          </div>
          <div
            style={revealAfter(320)}
            className={`flex-[2_1_var(--sidebar-width)] ${chartSlot}`}
          >
            <svg width="90" height="44" viewBox="0 0 90 44" fill="none" aria-hidden="true">
              <path d="M2 8h78M2 22h56M2 36h34" stroke="currentColor" strokeWidth="8" strokeDasharray="4 5" />
            </svg>
            <h2 className={`${strongText} text-ink`}>A comparison by group</h2>
            <p className={smallText}>Appears when your data has a category, such as region or product.</p>
          </div>
        </div>
      </Rail>

      <Rail label="PINNED">
        <div
          style={revealAfter(400)}
          className={`reveal flex flex-wrap items-center justify-between gap-16 p-24 ${slotBox}`}
        >
          <div>
            <h2 className={strongText}>Nothing pinned yet</h2>
            <p className={smallText}>
              Pin a chart from any Analyst answer and it is kept here, with the question you asked.
            </p>
          </div>
          <p className="type-mono-figure text-ink-faint">Files you open are read on this device</p>
        </div>
      </Rail>
    </div>
  );
}
