import type { ReactNode } from "react";

export type TableColumn<Row> = {
  key: string;
  header: ReactNode;
  cell: (row: Row) => ReactNode;
  /** Figures align right and use tabular numerals. */
  align?: "left" | "right";
  tone?: "ink" | "muted" | "faint";
  /** Marks the cell that names its row for screen readers. */
  rowHeader?: boolean;
  /** Evidence is mono by default. Use "text" for words. */
  font?: "mono" | "text";
  /** Lets long text wrap instead of widening the table. */
  wrap?: boolean;
};

type TableProps<Row> = {
  /** Names the table and its scrolling region for assistive technology. */
  label: string;
  columns: readonly TableColumn<Row>[];
  rows: readonly Row[];
  rowKey: (row: Row) => string;
  isRowCurrent?: (row: Row) => boolean;
  emptyMessage?: string;
};

const toneClass = {
  ink: "text-ink",
  muted: "text-ink-muted",
  faint: "text-ink-faint",
} as const;

const alignClass = (align: "left" | "right" = "left") =>
  align === "right" ? "text-right tabular-nums" : "text-left";

export function Table<Row>({
  label,
  columns,
  rows,
  rowKey,
  isRowCurrent,
  emptyMessage = "No rows to show.",
}: TableProps<Row>) {
  return (
    // Wide tables scroll inside their box, so the box must be reachable by keyboard.
    <div
      role="region"
      aria-label={label}
      tabIndex={0}
      className="relative overflow-x-auto rounded-card border border-rule"
    >
      <table className="type-body-compact w-full border-collapse">
        <caption className="sr-only">{label}</caption>
        <thead>
          <tr className="bg-surface-sunk">
            {columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                className={`type-label border-b border-rule-strong px-16 py-8 whitespace-nowrap text-ink ${alignClass(column.align)}`}
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr>
              <td colSpan={columns.length} className="px-16 py-8 text-ink-muted">
                {emptyMessage}
              </td>
            </tr>
          )}
          {rows.map((row) => {
            const current = isRowCurrent?.(row) ?? false;
            return (
              <tr
                key={rowKey(row)}
                aria-current={current ? "true" : undefined}
                className={`last:[&>*]:border-b-0 ${current ? "bg-accent-wash" : ""}`}
              >
                {columns.map((column) => {
                  // accent-wash is only rated for ink and ink-muted, so faint text steps up.
                  const tone = current && column.tone === "faint" ? "muted" : (column.tone ?? "ink");
                  const font = column.font === "text" ? "type-body-compact" : "type-mono-figure";
                  const wrapping = column.wrap ? "" : "whitespace-nowrap";
                  const className = `${font} border-b border-rule px-16 py-8 ${wrapping} ${toneClass[tone]} ${alignClass(column.align)}`;
                  return column.rowHeader ? (
                    <th key={column.key} scope="row" className={className}>
                      {column.cell(row)}
                    </th>
                  ) : (
                    <td key={column.key} className={className}>
                      {column.cell(row)}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
