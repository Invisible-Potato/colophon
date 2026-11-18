"use client";

import {
  pivotCell,
  pivotColumnTotal,
  pivotDistricts,
  pivotGrandTotal,
  pivotQuarters,
  pivotRowTotal,
  type Aggregate,
} from "@/lib/sample/pivot";

export type PivotSelection = { row: number; column: number };

const cellPad = "px-12 py-8 whitespace-nowrap";
const headerCell = `type-label border-b border-rule-strong text-ink-muted ${cellPad}`;
const totalCell = `type-nav bg-surface-inset text-right font-normal text-ink-muted tabular-nums ${cellPad}`;

export function PivotGrid({
  aggregate,
  selection,
  onSelect,
}: {
  aggregate: Aggregate;
  selection: PivotSelection;
  onSelect: (selection: PivotSelection) => void;
}) {
  return (
    <div role="region" aria-label="Pivot table" tabIndex={0} className="overflow-x-auto">
      <table className="w-full border-collapse">
        <thead>
          <tr>
            <th scope="col" className={`${headerCell} text-left`}>
              District
            </th>
            {pivotQuarters.map((quarter) => (
              <th key={quarter} scope="col" className={`${headerCell} text-right`}>
                {quarter}
              </th>
            ))}
            <th scope="col" className={`${headerCell} text-right`}>
              All quarters
            </th>
          </tr>
        </thead>
        <tbody>
          {pivotDistricts.map((district, row) => (
            <tr key={district} className="border-t border-rule first:border-t-0">
              <th scope="row" className={`type-button text-left ${cellPad}`}>
                {district}
              </th>
              {pivotQuarters.map((quarter, column) => {
                const selected = selection.row === row && selection.column === column;
                return (
                  <td key={quarter} className="p-0">
                    <button
                      type="button"
                      aria-pressed={selected}
                      aria-label={`${district}, ${quarter}: ${pivotCell(aggregate, row, column)}`}
                      onClick={() => onSelect({ row, column })}
                      className={`type-nav block w-full cursor-pointer border text-right font-normal tabular-nums focus-visible:-outline-offset-2 ${cellPad} ${
                        selected ? "border-accent bg-accent-wash" : "border-transparent hover:bg-accent-wash-soft"
                      }`}
                    >
                      {pivotCell(aggregate, row, column)}
                    </button>
                  </td>
                );
              })}
              <td className={totalCell}>{pivotRowTotal(aggregate, row)}</td>
            </tr>
          ))}
          <tr className="border-t border-rule-strong">
            <th scope="row" className={`type-label bg-surface-inset text-left text-ink-muted ${cellPad}`}>
              All districts
            </th>
            {pivotQuarters.map((quarter, column) => (
              <td key={quarter} className={totalCell}>
                {pivotColumnTotal(aggregate, column)}
              </td>
            ))}
            <td className={`${totalCell} font-semibold text-ink`}>{pivotGrandTotal(aggregate)}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}
