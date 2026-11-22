import { DataType, type Table } from "apache-arrow";
import type { ResultTable } from "../types";

function replacer(_key: string, value: unknown) {
  return typeof value === "bigint" ? value.toString() : value;
}

export function cellValue(value: unknown, type: DataType): string | number | boolean | null {
  if (value === null || value === undefined) return null;
  if (DataType.isDate(type) && typeof value === "number") {
    // Timestamps arrive as dates in milliseconds (ENGINE_QUERY_CONFIG), so keep a time of day when there is one.
    const iso = new Date(value).toISOString();
    return value % 86_400_000 === 0 ? iso.slice(0, 10) : iso.replace("T", " ").replace(/(\.000)?Z$/, "");
  }
  if (DataType.isTimestamp(type) && typeof value === "number") {
    return new Date(value).toISOString().replace("T", " ").replace(".000Z", "");
  }
  if (typeof value === "bigint") {
    return Number.isSafeInteger(Number(value)) ? Number(value) : value.toString();
  }
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return value;
  const plain = (value as { toJSON?: () => unknown }).toJSON?.() ?? value;
  return JSON.stringify(plain, replacer);
}

export function toResultTable(table: Table): ResultTable {
  const fields = table.schema.fields;
  const vectors = fields.map((_, index) => table.getChildAt(index));
  return {
    columns: fields.map((field) => ({ name: field.name, type: String(field.type) })),
    rows: Array.from({ length: table.numRows }, (_, row) =>
      vectors.map((vector, column) => cellValue(vector?.get(row), fields[column].type)),
    ),
  };
}
