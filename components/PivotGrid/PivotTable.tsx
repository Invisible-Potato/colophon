"use client";

import { formatCount } from "@/lib/format";
import { ALL, keyOf, type CellKey, type PivotCell, type PivotView } from "@/lib/pivot";

const cellPad = "px-12 py-8 whitespace-nowrap";
const headerCell = `type-label border-b border-rule-strong text-ink-muted ${cellPad}`;

const label = (value: string | null) => (value === null ? "(empty)" : value);
const same = (a: CellKey | null, b: CellKey) => a !== null && a.row === b.row && a.column === b.column;

function CellButton({
  cell,
  name,
  total,
  selected,
  format,
  onClick,
}: {
  cell: PivotCell | undefined;
  name: string;
  total?: boolean;
  selected: boolean;
  format: (value: number | null) => string;
  onClick: () => void;
}) {
  const shown = cell ? format(cell.value) : "";
  return (
    <td className={`p-0 ${total ? "bg-surface-inset" : ""}`}>
      <button
        type="button"
        aria-pressed={selected}
        aria-label={`${name}: ${shown || "no rows"}${cell ? `, from ${formatCount(cell.rows)} rows` : ""}`}
        disabled={!cell}
        onClick={onClick}
        className={`type-nav block w-full border text-right tabular-nums focus-visible:-outline-offset-2 ${cellPad} ${
          total ? "text-ink-muted" : ""
        } ${
          selected
            ? "cursor-pointer border-accent bg-accent-wash font-normal"
            : cell
              ? "cursor-pointer border-transparent font-normal hover:bg-accent-wash-soft"
              : "border-transparent font-normal"
        }`}
      >
        {shown}
      </button>
    </td>
  );
}

/** Draws a computed pivot. Every cell, total and the grand total opens the rows behind it. */
export function PivotTable({
  view,
  rowHeader,
  hasColumns,
  format,
  selected,
  onSelect,
}: {
  view: PivotView;
  rowHeader: string;
  hasColumns: boolean;
  format: (value: number | null) => string;
  selected: CellKey | null;
  onSelect: (key: CellKey) => void;
}) {
  return (
    <div role="region" aria-label="Pivot table" tabIndex={0} className="overflow-x-auto">
      <table className="w-full border-collapse">
        <thead>
          <tr>
            <th scope="col" className={`${headerCell} text-left`}>
              {rowHeader}
            </th>
            {view.columnKeys.map((column) => (
              <th key={keyOf(column)} scope="col" className={`${headerCell} text-right`}>
                {label(column)}
              </th>
            ))}
            <th scope="col" className={`${headerCell} text-right`}>
              {hasColumns ? "All" : "Value"}
            </th>
          </tr>
        </thead>
        <tbody>
          {view.rowKeys.map((row) => (
            <tr key={keyOf(row)} className="border-t border-rule first:border-t-0">
              <th scope="row" className={`type-button text-left ${cellPad}`}>
                {/* Wrapped, never cut short: Region IV-A and Region IV-B would both read "Region I…". */}
                <span className="block w-max max-w-[calc(2*var(--space-64))] break-words whitespace-normal">{label(row)}</span>
              </th>
              {view.columnKeys.map((column) => {
                const key = { row, column };
                return (
                  <CellButton
                    key={keyOf(column)}
                    cell={view.cells.get(`${keyOf(row)}|${keyOf(column)}`)}
                    name={`${label(row)}, ${label(column)}`}
                    selected={same(selected, key)}
                    format={format}
                    onClick={() => onSelect(key)}
                  />
                );
              })}
              <CellButton
                cell={view.rowTotals.get(keyOf(row))}
                name={hasColumns ? `${label(row)}, all` : label(row)}
                total={hasColumns}
                selected={same(selected, { row, column: ALL })}
                format={format}
                onClick={() => onSelect({ row, column: ALL })}
              />
            </tr>
          ))}
          <tr className="border-t border-rule-strong">
            <th scope="row" className={`type-label bg-surface-inset text-left text-ink-muted ${cellPad}`}>
              All
            </th>
            {view.columnKeys.map((column) => (
              <CellButton
                key={keyOf(column)}
                cell={view.columnTotals.get(keyOf(column))}
                name={`All, ${label(column)}`}
                total
                selected={same(selected, { row: ALL, column })}
                format={format}
                onClick={() => onSelect({ row: ALL, column })}
              />
            ))}
            <CellButton
              cell={view.grand}
              name="All rows"
              total
              selected={same(selected, { row: ALL, column: ALL })}
              format={format}
              onClick={() => onSelect({ row: ALL, column: ALL })}
            />
          </tr>
        </tbody>
      </table>
    </div>
  );
}
