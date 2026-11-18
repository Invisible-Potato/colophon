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

const zones = [
  { name: "Filters", hint: "Narrow the rows first: one commodity, one year" },
  { name: "Columns", hint: "What runs across the top: a date or a category" },
  { name: "Rows", hint: "What runs down the side: district, market, product" },
  { name: "Values", hint: "The figure in each cell: sum, average or count" },
];

export function Empty() {
  return (
    <div className={screenStack}>
      <NoDataBanner title="No table to pivot.">
        Load a file and its columns appear on the left, ready to drag. Everything here is worked out on
        this device.
      </NoDataBanner>

      <Rail label="BUILD">
        <div className="flex flex-wrap items-stretch gap-24">
          <aside style={revealAfter(120)} className={`reveal split-side p-16 ${slotBox}`}>
            <h2 className="type-label text-ink-muted">Columns in this file</h2>
            <p className={`mt-8 mb-16 ${faintText}`}>
              None yet. Each column of your file lands here with its type.
            </p>
            <EmptyRows count={4} />
            <dl className="mt-16 flex flex-col gap-12 border-t border-rule pt-12">
              {zones.map((zone) => (
                <div key={zone.name}>
                  <dt className="type-label text-ink-muted">{zone.name}</dt>
                  <dd className={`mt-4 flex min-h-48 items-center rounded-md border border-dashed border-rule-strong px-12 py-4 ${faintText}`}>
                    {zone.hint}
                  </dd>
                </div>
              ))}
            </dl>
          </aside>

          <div style={revealAfter(200)} className="reveal split-main flex flex-col gap-16">
            <div className={`flex flex-1 flex-col items-center justify-center gap-8 p-32 text-center ${slotBox}`}>
              <svg width="150" height="104" viewBox="0 0 150 104" fill="none" aria-hidden="true">
                <path
                  d="M1 17h148M1 46h148M1 75h148M44 1v102M79 1v102M114 1v102"
                  className="stroke-rule-strong"
                  strokeWidth="1.5"
                  strokeDasharray="4 5"
                />
                <rect x="80" y="47" width="33" height="27" className="fill-accent-wash" />
                <rect x="80.75" y="47.75" width="31.5" height="25.5" className="stroke-accent" strokeWidth="1.5" />
              </svg>
              <h2 className="font-semibold">Your table appears here</h2>
              <p className={smallText}>
                One row per value you put in Rows, one column per value in Columns, and the figure you
                chose in each cell.
              </p>
            </div>
            <div className={`flex flex-wrap items-center justify-between gap-12 p-24 ${slotBox}`}>
              <div>
                <h2 className={strongText}>Click any cell to see its rows</h2>
                <p className={`mt-4 max-w-measure-prose ${smallText}`}>
                  A pivot cell keeps the rows it was computed from, so you can check a figure, ask the
                  Analyst about it, or pin it.
                </p>
              </div>
              <p className="type-mono-figure text-ink-faint">No model call on this page</p>
            </div>
          </div>
        </div>
      </Rail>
    </div>
  );
}
