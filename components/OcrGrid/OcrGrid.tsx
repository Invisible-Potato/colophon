"use client";

import { ocrColumns } from "@/lib/sample/ocr";

export type OcrGridRow = { index: number; cells: readonly string[] };

export function OcrGrid({
  rows,
  selected,
  uncertain,
  onSelect,
}: {
  rows: readonly OcrGridRow[];
  selected: string;
  uncertain: ReadonlySet<string>;
  onSelect: (id: string) => void;
}) {
  return (
    <div role="region" aria-label="Cells read from the scan" tabIndex={0} className="overflow-x-auto">
      <table className="w-full border-collapse">
        <thead>
          <tr>
            {ocrColumns.map((column) => (
              <th
                key={column.label}
                scope="col"
                className={`type-label border-b border-rule-strong px-12 py-8 whitespace-nowrap text-ink-muted ${column.numeric ? "text-right" : "text-left"}`}
              >
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.index} className="border-t border-rule first:border-t-0">
              {row.cells.map((value, column) => {
                const id = `${row.index}-${column}`;
                const numeric = ocrColumns[column].numeric;
                const doubtful = uncertain.has(id);
                const isSelected = selected === id;
                return (
                  <td key={id} className="p-0">
                    <button
                      type="button"
                      aria-pressed={isSelected}
                      aria-label={`${ocrColumns[column].label}, row ${row.index + 1}: ${value}${doubtful ? ", uncertain" : ""}`}
                      onClick={() => onSelect(id)}
                      className={`block w-full cursor-pointer border px-12 py-8 whitespace-nowrap focus-visible:-outline-offset-2 ${
                        numeric ? "type-mono-figure text-right tabular-nums" : "type-nav text-left font-normal"
                      } ${isSelected ? "border-accent bg-accent-wash" : "border-transparent hover:bg-accent-wash-soft"}`}
                    >
                      <span className={doubtful ? "underline decoration-warning decoration-2 underline-offset-4" : ""}>
                        {value}
                      </span>
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
