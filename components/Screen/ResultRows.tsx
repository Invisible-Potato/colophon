import { useMemo } from "react";
import { Table, type TableColumn } from "@/components/ui/Table";
import { formatCount } from "@/lib/format";
import type { ResultTable } from "@/lib/types";

type Row = { index: number; cells: unknown[] };

export function ResultRows({
  result,
  label,
  limit = 200,
  currentRow = null,
}: {
  result: ResultTable;
  label: string;
  limit?: number;
  /** The row a clicked figure came from, marked so it can be found. */
  currentRow?: number | null;
}) {
  const columns = useMemo<readonly TableColumn<Row>[]>(
    () =>
      result.columns.map((column, index) => ({
        key: `${index}`,
        header: column.name,
        align: /^(u?int|float|decimal)/i.test(column.type) ? ("right" as const) : ("left" as const),
        cell: (row: Row) => {
          const value = row.cells[index];
          return value === null ? <span className="text-ink-muted">NULL</span> : String(value);
        },
      })),
    [result],
  );
  const total = result.rows.length;
  const shown = result.rows.slice(0, limit).map((cells, index) => ({ index, cells }));
  // A figure can point past the first rows shown, so its row is always included.
  const rows =
    currentRow !== null && currentRow >= limit && currentRow < total
      ? [...shown, { index: currentRow, cells: result.rows[currentRow] }]
      : shown;
  return (
    <div className="flex flex-col gap-8">
      {total > limit && (
        <p className="type-label font-normal text-ink-muted">
          First {formatCount(limit)} of {formatCount(total)} rows shown.
        </p>
      )}
      <Table
        label={label}
        columns={columns}
        rows={rows}
        rowKey={(row) => `${row.index}`}
        isRowCurrent={(row) => row.index === currentRow}
        emptyMessage="The query ran and returned no rows."
      />
    </div>
  );
}
