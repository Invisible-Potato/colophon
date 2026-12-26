"use client";

import { Table, type TableColumn } from "@/components/ui/Table";
import { percent, points, type Config } from "@/lib/results";

const isStart = (row: Config) => row.effect === null;

const columns: readonly TableColumn<Config>[] = [
  { key: "change", header: "What changed", cell: (row) => row.variable, font: "text", rowHeader: true },
  { key: "setting", header: "Setting", cell: (row) => row.setting, font: "text", tone: "muted", wrap: true },
  { key: "right", header: "Right", cell: (row) => `${row.passed}/${row.n}`, align: "right" },
  { key: "accuracy", header: "Accuracy", cell: (row) => percent(row.point), align: "right" },
  { key: "delta", header: "Change", cell: (row) => points(row.effect), align: "right" },
  {
    key: "range",
    header: "Range",
    cell: (row) => (row.ci ? `${points(row.ci[0])} to ${points(row.ci[1])}` : "—"),
    align: "right",
    tone: "muted",
  },
  {
    key: "flipped",
    header: "Gained / lost",
    cell: (row) => (isStart(row) ? "—" : `${row.gained.length} / ${row.lost.length}`),
    align: "right",
    tone: "muted",
  },
];

export function ConfigTable({ configs }: { configs: readonly Config[] }) {
  return (
    <Table
      label="Results by configuration"
      columns={columns}
      rows={configs}
      rowKey={(row) => `${row.variable}:${row.setting}`}
      isRowCurrent={isStart}
    />
  );
}
