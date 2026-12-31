"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type KeyboardEvent } from "react";
import { cardBox, compactMuted, GlyphLine, Rail, smallText } from "@/components/Screen/parts";
import { useDataSession } from "@/components/Screen/SampleState";
import { SidePanel } from "@/components/Screen/SidePanel";
import { Button } from "@/components/ui/Button";
import { Segmented } from "@/components/ui/Segmented";
import { Table, type TableColumn } from "@/components/ui/Table";
import { RESULT_ROW_LIMIT } from "@/lib/duck/client";
import { runSql, type LoadedFile, type TimedResult } from "@/lib/duck/session";
import { quoteIdentifier } from "@/lib/duck/sql-quote";
import { peekDraft, takeDraft } from "@/lib/handoff";
import { formatCount, formatDuration } from "@/lib/format";
import { previewSql, starterQueries } from "@/lib/queries";
import { Outcome } from "./Outcome";

const DISPLAY_ROW_LIMIT = 200;

type ExampleId = "runs" | "blocked" | "mistake";
type ResultRow = { index: number; cells: unknown[] };

const exampleOptions: readonly { value: ExampleId; label: string }[] = [
  { value: "runs", label: "A query that runs" },
  { value: "blocked", label: "One the guard blocks" },
  { value: "mistake", label: "One with a mistake" },
];

function exampleSql(id: ExampleId, table: string) {
  const name = quoteIdentifier(table);
  if (id === "blocked") return `DELETE FROM ${name}`;
  if (id === "mistake") return `SELECT no_such_column FROM ${name}`;
  return previewSql(table, 20);
}

function ResultView({ run }: { run: TimedResult }) {
  const { outcome } = run;
  const columns = useMemo<readonly TableColumn<ResultRow>[]>(() => {
    if (outcome.status !== "ok") return [];
    return outcome.result.columns.map((column, index) => ({
      key: `${index}`,
      header: column.name,
      align: /^(u?int|float|decimal)/i.test(column.type) ? ("right" as const) : ("left" as const),
      cell: (row: ResultRow) => {
        const value = row.cells[index];
        return value === null ? <span className="text-ink-muted">NULL</span> : String(value);
      },
    }));
  }, [outcome]);

  if (outcome.status === "refused") {
    return (
      <Outcome status="critical" title="Refused before it ran" error={outcome.reason}>
        <p className="type-nav max-w-measure-prose font-normal text-ink-muted">
          The guard read the parsed statement, so nothing was sent to the engine.
        </p>
      </Outcome>
    );
  }
  if (outcome.status === "failed") {
    return (
      <Outcome status="warning" title="The engine could not run that" error={outcome.error}>
        <p className="type-nav max-w-measure-prose font-normal text-ink-muted">
          It passed the guard and failed in the engine. No rows came back and nothing was guessed.
        </p>
      </Outcome>
    );
  }
  if (outcome.status === "too-large") {
    return (
      <GlyphLine status="warning" className="type-body-compact text-ink-muted">
        This result has more than {formatCount(RESULT_ROW_LIMIT)} rows. Add a LIMIT or group the rows.
      </GlyphLine>
    );
  }
  if (outcome.status === "timed-out") {
    return (
      <GlyphLine status="warning" className="type-body-compact text-ink-muted">
        The query was stopped because it took too long. Try a narrower one.
      </GlyphLine>
    );
  }

  const rows = outcome.result.rows.slice(0, DISPLAY_ROW_LIMIT).map((cells, index) => ({ index, cells }));
  const total = outcome.result.rows.length;
  return (
    <section aria-label="Query result" className="flex flex-col gap-8">
      <h2 className="type-button">
        {formatCount(total)} {total === 1 ? "row" : "rows"} returned
        {total > DISPLAY_ROW_LIMIT ? `, first ${DISPLAY_ROW_LIMIT} shown` : ""}
      </h2>
      <Table
        label="Query result rows"
        columns={columns}
        rows={rows}
        rowKey={(row) => `${row.index}`}
        emptyMessage="The query ran and returned no rows."
      />
    </section>
  );
}

function Console({ file }: { file: LoadedFile }) {
  // A query handed over from the Dashboard or Pivot page replaces the example.
  const [example, setExample] = useState<ExampleId | null>(() => (peekDraft("sql") ? null : "runs"));
  const [sql, setSql] = useState(() => peekDraft("sql")?.text ?? exampleSql("runs", file.tableName));
  const [running, setRunning] = useState(false);
  const [run, setRun] = useState<TimedResult | null>(null);

  async function execute(text = sql) {
    if (running) return;
    setRunning(true);
    try {
      setRun(await runSql(text));
    } finally {
      setRunning(false);
    }
  }

  useEffect(() => {
    const draft = takeDraft("sql");
    if (draft?.run) void runSql(draft.text).then(setRun);
  }, []);

  function chooseExample(id: ExampleId) {
    setExample(id);
    setSql(exampleSql(id, file.tableName));
    setRun(null);
  }

  function startFrom(query: string) {
    setExample(null);
    setSql(query);
    void execute(query);
  }

  function handleKey(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      void execute();
    }
  }

  const status = run?.outcome.status;
  const refused = status === "refused";

  return (
    <div className="flex flex-col gap-32">
      <Rail>
        <div className="flex flex-wrap items-end justify-between gap-16">
          <div className="min-w-0">
            <h1 className="type-display-title">Query console</h1>
            <p className={`mt-4 break-words ${compactMuted}`}>
              {file.tableName}
              {file.rows === null ? "" : ` · ${formatCount(file.rows)} rows`} · read-only · DuckDB{" "}
              {file.engineVersion} in this tab
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-12">
            <span className="type-mono-figure text-ink-muted">Try:</span>
            <Segmented
              label="Example queries"
              options={exampleOptions}
              value={example ?? ("" as ExampleId)}
              onChange={chooseExample}
            />
          </div>
        </div>
      </Rail>

      <Rail label="QUERY">
        <div className="@container flex flex-wrap items-start gap-24">
          <SidePanel label="Tables you can query" className={`p-16 ${cardBox}`}>
            <h2 className="type-label px-4 pb-8 text-ink-muted">Tables you can query</h2>
            {[
              { name: file.tableName, columns: file.columns },
              ...(file.second?.status === "ready" ? [{ name: file.second.tableName, columns: file.second.columns }] : []),
            ].map((table) => (
              <div key={table.name} className="mb-8">
                <div className="type-mono-figure flex flex-wrap items-center gap-x-8 rounded-md bg-accent-wash-soft px-8 py-4">
                  <span aria-hidden="true" className="text-accent">
                    ▣
                  </span>
                  <span className="min-w-0 flex-auto break-words">{table.name}</span>
                  <span className="shrink-0 text-ink-muted">{table.columns.length} cols</span>
                </div>
                <ul className="mt-4 flex flex-col">
                  {table.columns.map((column) => (
                    <li key={column.name} className="type-mono-figure flex justify-between gap-8 py-4 pr-8 pl-24">
                      <span className="min-w-0 break-words text-ink-muted">{column.name}</span>
                      <span className="shrink-0 text-ink-faint">{column.type}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </SidePanel>

          <div className="split-main flex flex-col gap-16">
            <section aria-label="Query editor" className={`overflow-hidden ${cardBox}`}>
              <div className="flex flex-wrap items-center justify-between gap-12 border-b border-rule px-16 py-12">
                <label htmlFor="sql-editor" className="type-mono-figure text-ink-muted">
                  query.sql
                </label>
                <div className="flex flex-wrap items-center gap-12">
                  <span className="type-mono-figure text-ink-muted">Ctrl+Enter to run</span>
                  <Button variant="primary" onClick={() => void execute()}>
                    {running ? "Running" : "Run"}
                  </Button>
                </div>
              </div>
              <textarea
                id="sql-editor"
                value={sql}
                spellCheck={false}
                rows={8}
                onChange={(event) => setSql(event.target.value)}
                onKeyDown={handleKey}
                className="type-mono-code block w-full resize-y bg-surface-sunk p-16 text-ink focus-visible:-outline-offset-2"
              />
              <div className="flex min-h-48 flex-wrap items-center justify-between gap-12 border-t border-rule bg-surface-inset px-16 py-8">
                {run ? (
                  <GlyphLine status={refused ? "critical" : "good"}>
                    {refused ? "Blocked by the guard. Not sent to the engine" : "The guard passed it"}
                  </GlyphLine>
                ) : (
                  <span className={smallText}>Every query passes the guard before it runs.</span>
                )}
                {run && <span className="type-mono-figure text-ink-muted">{formatDuration(run.ms)}</span>}
              </div>
            </section>
            <div aria-live="polite" className="flex flex-col gap-16">
              {run && <ResultView run={run} />}
            </div>
            {!run && (
              <section aria-labelledby="start-heading">
                <h2 id="start-heading" className="type-label mb-12">
                  Or start from one of these
                </h2>
                <ul className={`cell-grid [--cell-min:max(calc(var(--space-96)*3),40%)] ${cardBox}`}>
                  {starterQueries(file.tableName, file.columns).map((query) => (
                    <li key={query.title} className="flex">
                      {/* The rounded box clips outside rings, so this ring sits inside the cell. */}
                      <button
                        type="button"
                        onClick={() => startFrom(query.sql)}
                        className="w-full min-w-0 cursor-pointer p-16 text-left hover:bg-accent-wash-soft focus-visible:-outline-offset-2"
                      >
                        <span className="type-body-compact block font-semibold">{query.title}</span>
                        <span className="type-mono-figure mt-4 block truncate text-ink-muted">{query.sql.replace(/\s+/g, " ")}</span>
                      </button>
                    </li>
                  ))}
                </ul>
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
                Nothing on this page calls the model, and files you open are read in this tab.
              </GlyphLine>
            </div>
            <Link href="/dataset" className="type-button">
              Back to the Dataset
            </Link>
          </div>
        </Rail>
      </div>
    </div>
  );
}

export function Real() {
  const session = useDataSession();
  return session.status === "ready" ? <Console key={session.file.tableName} file={session.file} /> : null;
}
