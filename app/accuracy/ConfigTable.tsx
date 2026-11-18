"use client";

import { Table, type TableColumn } from "@/components/ui/Table";
import { sampleConfigs, type SampleConfig } from "@/lib/accuracy-sample";

const columns: readonly TableColumn<SampleConfig>[] = [
  { key: "change", header: "What changed", cell: (row) => row.change, font: "text", rowHeader: true },
  { key: "setting", header: "Setting", cell: (row) => row.setting, font: "text", tone: "muted" },
  { key: "accuracy", header: "Accuracy", cell: (row) => row.accuracy, align: "right" },
  { key: "delta", header: "Change", cell: (row) => row.delta, align: "right" },
  { key: "range", header: "Range", cell: (row) => row.range, align: "right", tone: "muted" },
];

export function ConfigTable() {
  return (
    <Table
      label="Sample results by configuration"
      columns={columns}
      rows={sampleConfigs}
      rowKey={(row) => row.change}
    />
  );
}
