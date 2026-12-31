"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { PivotTable } from "@/components/PivotGrid/PivotTable";
import { ResultRows } from "@/components/Screen/ResultRows";
import { cardBox, compactMuted, GlyphLine, Rail, smallText, strongText } from "@/components/Screen/parts";
import { useDataSession } from "@/components/Screen/SampleState";
import { SidePanel } from "@/components/Screen/SidePanel";
import { Button } from "@/components/ui/Button";
import { Segmented } from "@/components/ui/Segmented";
import { formatFigure } from "@/lib/agent/result-shape";
import { columnRoles, isDateType, isNumberType, isTextType } from "@/lib/columns";
import { runSql, type LoadedFile } from "@/lib/duck/session";
import { formatCount, formatDuration } from "@/lib/format";
import { setDraft } from "@/lib/handoff";
import { addPin } from "@/lib/pins";
import {
  aggregateWord,
  ALL,
  DRILL_LIMIT,
  drillSql,
  filterValuesSql,
  keyOf,
  pivotChartSql,
  pivotCsv,
  pivotSql,
  readPivot,
  type Aggregate,
  type CellKey,
  type DateBucket,
  type PivotAxis,
  type PivotSpec,
  type PivotView,
} from "@/lib/pivot";
import type { ResultTable } from "@/lib/types";

const aggregates: readonly { value: Aggregate; label: string }[] = [
  { value: "sum", label: "Sum" },
  { value: "avg", label: "Average" },
  { value: "count", label: "Count" },
];

const select =
  "type-nav min-w-0 flex-1 rounded-sm border border-rule-strong bg-surface px-8 py-4 font-normal text-ink pointer-coarse:min-h-target-min";
const zoneBox = "flex flex-wrap items-center gap-8 rounded-md border border-dashed p-4";

const label = (value: string | null) => (value === null ? "(empty)" : value);
const NONE = "";
const EMPTY_VALUE = "\u0000empty";

function kindGlyph(type: string) {
  if (isNumberType(type)) return "#";
  if (isDateType(type)) return "◷";
  return "A";
}

function defaultSpec(file: LoadedFile): PivotSpec {
  const roles = columnRoles(file.columns);
  const rows = roles.group ?? file.columns[0]?.name ?? "";
  return {
    table: file.tableName,
    rows: { column: rows, bucket: null },
    columns: roles.date ? { column: roles.date, bucket: "quarter" } : null,
    value: roles.measure,
    aggregate: roles.measure ? "avg" : "count",
    filter: null,
  };
}

function AxisPicker({
  name,
  hint,
  axis,
  options,
  types,
  optional,
  active,
  onChange,
}: {
  name: string;
  hint: string;
  axis: PivotAxis | null;
  options: string[];
  types: Map<string, string>;
  optional: boolean;
  active?: boolean;
  onChange: (axis: PivotAxis | null) => void;
}) {
  const dated = axis ? isDateType(types.get(axis.column) ?? "") : false;
  return (
    <div>
      <div className="mb-4 flex items-baseline justify-between gap-8">
        <span className="type-label text-ink-muted">{name}</span>
        <span className="type-mono-figure text-ink-muted">{hint}</span>
      </div>
      <div className={`${zoneBox} ${active ? "border-accent bg-accent-wash-soft" : "border-rule-strong bg-surface-inset"}`}>
        <select
          aria-label={`${name}: column`}
          className={select}
          value={axis?.column ?? NONE}
          onChange={(event) => {
            const column = event.target.value;
            if (!column) return onChange(null);
            onChange({ column, bucket: isDateType(types.get(column) ?? "") ? "quarter" : null });
          }}
        >
          {optional && <option value={NONE}>None</option>}
          {options.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
        {axis && dated && (
          <select
            aria-label={`${name}: group dates by`}
            className={select}
            value={axis.bucket ?? "quarter"}
            onChange={(event) => onChange({ ...axis, bucket: event.target.value as DateBucket })}
          >
            <option value="year">by year</option>
            <option value="quarter">by quarter</option>
            <option value="month">by month</option>
          </select>
        )}
      </div>
    </div>
  );
}

// Each result remembers what it was computed for, so a stale one is ignored rather than cleared.
type Grid = { sql: string } & ({ view: PivotView; ms: number } | { error: string });
type Drill = { key: CellKey; spec: PivotSpec } & ({ rows: ResultTable; count: number; all: string } | { error: string });

function Builder({ file }: { file: LoadedFile }) {
  const router = useRouter();
  const columns = useMemo(() => file.columns.map(({ name, type }) => ({ name, type })), [file.columns]);
  const types = useMemo(() => new Map(columns.map(({ name, type }) => [name, type])), [columns]);
  const groupable = columns.filter(({ type }) => isTextType(type) || isDateType(type) || /^(BOOLEAN|U?TINYINT|U?SMALLINT|U?INTEGER|U?BIGINT)/i.test(type)).map(({ name }) => name);
  const numeric = columns.filter(({ type }) => isNumberType(type)).map(({ name }) => name);

  const [spec, setSpec] = useState<PivotSpec>(() => defaultSpec(file));
  const [computed, setComputed] = useState<Grid | null>(null);
  const [selected, setSelected] = useState<CellKey | null>(null);
  const [drilled, setDrilled] = useState<Drill | null>(null);
  const [filterValues, setFilterValues] = useState<{ column: string; values: (string | null)[] } | null>(null);
  const [pinnedFor, setPinnedFor] = useState<PivotSpec | null>(null);
  const pinned = pinnedFor === spec;

  // Building the SQL can fail on a choice that does not fit, which is shown, not thrown.
  const planned = useMemo<{ sql: string } | { error: string }>(() => {
    try {
      return { sql: pivotSql(spec, columns) };
    } catch (error) {
      return { error: error instanceof Error ? error.message : String(error) };
    }
  }, [spec, columns]);
  const grid: Grid | null =
    "error" in planned ? { sql: "", error: planned.error } : computed?.sql === planned.sql ? computed : null;
  const drill = drilled && drilled.key === selected && drilled.spec === spec ? drilled : null;

  const format = (value: number | null) => (value === null ? "" : formatFigure(value));
  const valueName = spec.aggregate === "count" ? "rows" : (spec.value ?? "");
  const title = `${aggregateWord[spec.aggregate]} of ${valueName}, by ${spec.rows.column}${spec.columns ? ` and ${spec.columns.column}` : ""}`;

  useEffect(() => {
    if (!("sql" in planned)) return;
    let cancelled = false;
    const { sql } = planned;
    void runSql(sql).then(({ outcome, ms }) => {
      if (cancelled) return;
      if (outcome.status !== "ok") {
        const error = outcome.status === "refused" ? outcome.reason : outcome.status === "failed" ? outcome.error : outcome.status;
        setComputed({ sql, error });
        return;
      }
      const view = readPivot(outcome.result, spec, columns);
      setComputed({ sql, view, ms });
      const firstRow = view.rowKeys[0];
      setSelected(firstRow === undefined ? null : { row: firstRow, column: view.columnKeys[0] ?? ALL });
    });
    return () => {
      cancelled = true;
    };
  }, [planned, spec, columns]);

  useEffect(() => {
    if (!selected) return;
    let cancelled = false;
    const key = selected;
    const sql = drillSql(spec, columns, key);
    void Promise.all([runSql(sql.rows), runSql(sql.count)]).then(([rows, count]) => {
      if (cancelled) return;
      if (rows.outcome.status !== "ok" || count.outcome.status !== "ok") {
        setDrilled({ key, spec, error: "The rows behind this cell could not be read." });
        return;
      }
      setDrilled({ key, spec, rows: rows.outcome.result, count: Number(count.outcome.result.rows[0]?.[0] ?? 0), all: sql.all });
    });
    return () => {
      cancelled = true;
    };
  }, [selected, spec, columns]);

  const filterColumn = spec.filter?.column ?? null;
  useEffect(() => {
    if (!filterColumn) return;
    let cancelled = false;
    void runSql(filterValuesSql(spec.table, columns, filterColumn)).then(({ outcome }) => {
      if (!cancelled && outcome.status === "ok") {
        setFilterValues({ column: filterColumn, values: outcome.result.rows.map(([value]) => (value === null ? null : String(value))) });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [filterColumn, spec.table, columns]);
  const valuesToFilter = filterValues && filterValues.column === filterColumn ? filterValues.values : [];

  const view = grid && "view" in grid ? grid.view : null;
  const cellName = selected
    ? [selected.row === ALL ? "All" : label(selected.row), ...(spec.columns ? [selected.column === ALL ? "All" : label(selected.column)] : [])].join(" × ")
    : "";
  const selectedCell = !view || !selected
    ? undefined
    : selected.row === ALL && selected.column === ALL
      ? view.grand
      : selected.row === ALL
        ? view.columnTotals.get(keyOf(selected.column))
        : selected.column === ALL || !spec.columns
          ? view.rowTotals.get(keyOf(selected.row))
          : view.cells.get(`${keyOf(selected.row)}|${keyOf(selected.column)}`);

  function exportCsv() {
    if (!view) return;
    const blob = new Blob([pivotCsv(view, spec, format)], { type: "text/csv" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `${spec.table}-pivot.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  function askAboutCell() {
    if (!selected) return;
    const parts = [
      selected.row === ALL ? null : `${spec.rows.column} ${label(selected.row)}`,
      spec.columns && selected.column !== ALL ? `${spec.columns.column} ${label(selected.column)}` : null,
    ].filter(Boolean);
    setDraft({
      target: "question",
      text: `What explains the ${aggregateWord[spec.aggregate].toLowerCase()} of ${valueName}${parts.length ? ` for ${parts.join(" in ")}` : ""}?`,
    });
    router.push("/analyst");
  }

  async function pin() {
    if (!file.datasetHash) return;
    const { sql, chart } = pivotChartSql(spec, columns);
    const kept = await addPin(file.datasetHash, { question: title, sql, chart, source: "pivot" });
    if (kept) setPinnedFor(spec);
  }

  const zoneHint = (axis: PivotAxis | null) => (axis?.bucket ? `by ${axis.bucket}` : axis ? "values" : "none");

  return (
    <div className="flex flex-col gap-32">
      <Rail>
        <div className="flex flex-wrap items-end justify-between gap-16">
          <div className="min-w-0">
            <h1 className="type-display-title break-words">{title}</h1>
            <p className={`mt-4 break-words ${compactMuted}`}>
              {file.fileName}
              {view && ` · ${formatCount(view.grand.rows)} rows in scope`}
              {grid && "ms" in grid && ` · computed in ${formatDuration(grid.ms)}`}
            </p>
          </div>
          <div className="flex flex-wrap items-start gap-12">
            <Segmented
              label="How values are combined"
              options={numeric.length > 0 ? aggregates : aggregates.filter(({ value }) => value === "count")}
              value={spec.aggregate}
              onChange={(aggregate) => setSpec((current) => ({ ...current, aggregate, value: current.value ?? numeric[0] ?? null }))}
            />
            <Button onClick={exportCsv} aria-disabled={!view}>
              Export CSV
            </Button>
          </div>
        </div>
      </Rail>

      <Rail label="BUILD">
        <div className="@container flex flex-wrap items-start gap-24">
          <SidePanel label="Build the pivot" className="flex flex-col gap-16">
            <section className={`p-16 ${cardBox}`}>
              <h2 className="type-label px-4 pb-8 text-ink-muted">Columns in this file</h2>
              <ul className="flex flex-col gap-4">
                {columns.map((column) => {
                  const used = [spec.rows.column, spec.columns?.column, spec.aggregate === "count" ? null : spec.value, spec.filter?.column].includes(column.name);
                  return (
                    <li key={column.name} className={`flex items-center gap-8 rounded-md border border-rule px-8 py-4 ${used ? "bg-accent-wash-soft" : ""}`}>
                      <span aria-hidden="true" className="type-mono-figure w-16 text-center text-ink-muted">
                        {kindGlyph(column.type)}
                      </span>
                      <span className="type-nav min-w-0 flex-1 break-words font-normal">{column.name}</span>
                      {used && <span className="type-label font-normal text-ink-muted">in use</span>}
                    </li>
                  );
                })}
              </ul>
              <p className={`mt-12 border-t border-rule pt-12 ${smallText}`}>
                Pick a column for each box below. # is a number, A text, ◷ a date.
              </p>
            </section>

            <section aria-label="Pivot layout" className={`flex flex-col gap-12 p-16 ${cardBox}`}>
              <div>
                <div className="mb-4 flex items-baseline justify-between gap-8">
                  <span className="type-label text-ink-muted">Filters</span>
                  <span className="type-mono-figure text-ink-muted">{spec.filter ? "1" : "none"}</span>
                </div>
                <div className={`${zoneBox} border-rule-strong bg-surface-inset`}>
                  <select
                    aria-label="Filter: column"
                    className={select}
                    value={spec.filter?.column ?? NONE}
                    onChange={(event) =>
                      setSpec((current) => ({ ...current, filter: event.target.value ? { column: event.target.value, value: null } : null }))
                    }
                  >
                    <option value={NONE}>None</option>
                    {groupable.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                  {spec.filter && (
                    <select
                      aria-label="Filter: value"
                      className={select}
                      value={spec.filter.value ?? EMPTY_VALUE}
                      onChange={(event) =>
                        setSpec((current) =>
                          current.filter
                            ? { ...current, filter: { ...current.filter, value: event.target.value === EMPTY_VALUE ? null : event.target.value } }
                            : current,
                        )
                      }
                    >
                      {valuesToFilter.map((value) => (
                        <option key={value ?? EMPTY_VALUE} value={value ?? EMPTY_VALUE}>
                          {label(value)}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </div>
              <AxisPicker
                name="Columns"
                hint={zoneHint(spec.columns)}
                axis={spec.columns}
                options={groupable}
                types={types}
                optional
                onChange={(axis) => setSpec((current) => ({ ...current, columns: axis }))}
              />
              <AxisPicker
                name="Rows"
                hint={view ? `${view.rowKeys.length} shown` : zoneHint(spec.rows)}
                axis={spec.rows}
                options={groupable}
                types={types}
                optional={false}
                onChange={(axis) => axis && setSpec((current) => ({ ...current, rows: axis }))}
              />
              <div>
                <div className="mb-4 flex items-baseline justify-between gap-8">
                  <span className="type-label text-ink-muted">Values</span>
                  <span className="type-mono-figure text-ink-muted">{aggregateWord[spec.aggregate]}</span>
                </div>
                <div className={`${zoneBox} border-accent bg-accent-wash-soft`}>
                  {spec.aggregate === "count" ? (
                    <span className="type-label rounded-sm border border-rule-strong bg-accent-wash px-8 py-4 font-normal">rows · Count</span>
                  ) : (
                    <select
                      aria-label="Values: column"
                      className={select}
                      value={spec.value ?? NONE}
                      onChange={(event) => setSpec((current) => ({ ...current, value: event.target.value }))}
                    >
                      {numeric.map((option) => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </div>
            </section>
          </SidePanel>

          <div className="split-main flex flex-col gap-16">
            <section className={`overflow-hidden ${cardBox}`}>
              <div className="flex flex-wrap items-baseline justify-between gap-12 border-b border-rule px-16 py-12">
                <h2 className="type-button">{title}</h2>
                {view && (
                  <span className="type-mono-figure text-ink-muted">
                    {view.rowKeys.length} rows{spec.columns ? ` × ${view.columnKeys.length} columns` : ""}
                  </span>
                )}
              </div>
              {!grid && (
                <p role="status" className={`p-16 ${compactMuted}`}>
                  Computing…
                </p>
              )}
              {grid && "error" in grid && (
                <div className="p-16">
                  <GlyphLine status="critical" className={compactMuted}>
                    {grid.error}
                  </GlyphLine>
                </div>
              )}
              {view && (
                <PivotTable
                  view={view}
                  rowHeader={spec.rows.column}
                  hasColumns={Boolean(spec.columns)}
                  format={format}
                  selected={selected}
                  onSelect={setSelected}
                />
              )}
              {view && (view.hiddenRows > 0 || view.hiddenColumns > 0) && (
                <p className={`border-t border-rule px-16 py-8 ${smallText}`}>
                  Showing the {view.rowKeys.length} most frequent rows
                  {view.hiddenColumns > 0 ? ` and ${view.columnKeys.length} columns` : ""}. The totals include all of them.
                </p>
              )}
            </section>

            {selected && view && (
              <section aria-label="Rows behind the selected cell" className="flex flex-col gap-12 rounded-lg border border-rule bg-surface-inset p-16">
                <div className="flex flex-wrap items-baseline justify-between gap-12">
                  <div>
                    <h2 className={strongText}>{cellName}</h2>
                    <p className={`mt-4 ${smallText}`}>
                      {aggregateWord[spec.aggregate]} of {valueName} = {format(selectedCell?.value ?? null) || "no value"} · computed
                      from {formatCount(selectedCell?.rows ?? 0)} rows
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-12">
                    <Button variant="quiet" size="sm" onClick={askAboutCell}>
                      Ask about this cell
                    </Button>
                    {file.datasetHash && (
                      <Button variant="quiet" size="sm" aria-pressed={pinned} onClick={() => void pin()}>
                        {pinned ? "Pinned to Dashboard" : "Pin to Dashboard"}
                      </Button>
                    )}
                  </div>
                </div>
                {drill && "error" in drill && (
                  <GlyphLine status="critical" className={compactMuted}>
                    {drill.error}
                  </GlyphLine>
                )}
                {drill && "rows" in drill && (
                  <>
                    <ResultRows result={drill.rows} label="Rows behind the selected cell" limit={DRILL_LIMIT} />
                    <div className="flex flex-wrap items-baseline justify-between gap-12">
                      <span className="type-mono-figure text-ink-muted">
                        {drill.count > drill.rows.rows.length
                          ? `First ${formatCount(drill.rows.rows.length)} of ${formatCount(drill.count)} rows behind this cell`
                          : `All ${formatCount(drill.count)} rows behind this cell`}
                      </span>
                      <Button
                        variant="quiet"
                        size="sm"
                        onClick={() => {
                          setDraft({ target: "sql", text: drill.all, run: true });
                          router.push("/sql");
                        }}
                      >
                        See all rows in SQL Lab
                      </Button>
                    </div>
                  </>
                )}
              </section>
            )}
          </div>
        </div>
      </Rail>

      <div className="border-t border-rule pt-24">
        <Rail>
          <div className="flex flex-wrap items-center justify-between gap-16">
            <div className="max-w-measure-prose">
              <GlyphLine status="good">
                A pivot is computed in this tab, through the same guard as SQL Lab. This page never calls the model,
                so not even your column names are sent.{" "}
                {file.cleaning.fixes.some((fix) => fix.state === "applied") ? (
                  <>
                    Figures use the fixes made on the{" "}
                    <Link href="/dataset" className="underline">
                      Dataset page
                    </Link>
                    .
                  </>
                ) : (
                  "No fixes are applied."
                )}
              </GlyphLine>
            </div>
            <Link href="/analyst" className="type-button">
              Ask a question instead
            </Link>
          </div>
        </Rail>
      </div>
    </div>
  );
}

export function Real() {
  const session = useDataSession();
  return session.status === "ready" ? <Builder key={`${session.file.tableName}-${session.file.datasetHash}`} file={session.file} /> : null;
}
