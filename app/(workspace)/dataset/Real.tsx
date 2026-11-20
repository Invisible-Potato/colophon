"use client";

import { FixList } from "@/components/CleanPanel/FixList";
import { DropArea, FilePicker } from "@/components/Screen/FileLoading";
import { compactMuted, GlyphLine, Rail, smallText } from "@/components/Screen/parts";
import { RemoveFileButton, useDataSession } from "@/components/Screen/SampleState";
import { ButtonLink } from "@/components/ui/Button";
import { Table, type TableColumn } from "@/components/ui/Table";
import { describeFix } from "@/lib/clean/detect";
import { LOAD_STAGES, setFixState, undoAllFixes, type LoadedFile } from "@/lib/duck/session";
import { formatBytes, formatCount, formatDuration, formatPercent } from "@/lib/format";
import type { ColumnMeta } from "@/lib/types";
import { JoinStrip } from "./Join";
import { MeaningStrip } from "./Meanings";

const notAvailable = "not available";

const profileColumns: readonly TableColumn<ColumnMeta>[] = [
  { key: "name", header: "Column", cell: (row) => row.name, rowHeader: true },
  { key: "type", header: "Type", cell: (row) => row.type, tone: "faint" },
  {
    key: "missing",
    header: "Missing",
    align: "right",
    tone: "muted",
    cell: (row) => (row.missing === null ? notAvailable : formatPercent(row.missing)),
  },
  {
    key: "distinct",
    header: "Distinct (approx.)",
    align: "right",
    tone: "muted",
    cell: (row) => (row.distinct === null ? notAvailable : formatCount(row.distinct)),
  },
  { key: "sample", header: "Sample", tone: "muted", cell: (row) => row.sample ?? "no value" },
];

const fixWord = (count: number) => (count === 1 ? "fix" : "fixes");

function Cleaning({ file }: { file: LoadedFile }) {
  const { cleaning } = file;
  const { fixes, unchecked, rawRows, replayed, notReplayed, remembered, updating, error } = cleaning;
  const rowsChanged = rawRows !== null && file.rows !== null && rawRows !== file.rows;

  return (
    <Rail label="CLEAN">
      <FixList
        level={2}
        fixes={fixes.map((fix) => ({ ...fix, ...describeFix(fix) }))}
        onSet={(id, state) => void setFixState(id, state)}
        onUndoAll={() => void undoAllFixes()}
      />
      <div className="mt-12 flex flex-col gap-8">
        {fixes.length === 0 && unchecked.length === 0 && (
          <GlyphLine status="good" className={compactMuted}>
            The six defect checks found nothing to fix.
          </GlyphLine>
        )}
        {replayed > 0 && (
          <GlyphLine status="good" className={compactMuted}>
            Reapplied {replayed} {fixWord(replayed)} you made earlier on this exact file.
          </GlyphLine>
        )}
        {notReplayed > 0 && (
          <GlyphLine status="warning" className={compactMuted}>
            {notReplayed} earlier {fixWord(notReplayed)} no longer matched this file, so{" "}
            {notReplayed === 1 ? "it was" : "they were"} not applied.
          </GlyphLine>
        )}
        {unchecked.length > 0 && (
          <GlyphLine status="warning" className={compactMuted}>
            Not checked, so defects may remain: {unchecked.join(", ")}.
          </GlyphLine>
        )}
        {rowsChanged && (
          <GlyphLine status="good" className={compactMuted}>
            {formatCount(rawRows)} rows in the file, {formatCount(file.rows ?? 0)} after fixes.
          </GlyphLine>
        )}
        {!remembered && fixes.some((fix) => fix.state !== "undone") && (
          <GlyphLine status="warning" className={compactMuted}>
            This browser would not store your choices, so they will be lost when the page closes.
          </GlyphLine>
        )}
        {error && (
          <GlyphLine status="critical" className={compactMuted}>
            {error}
          </GlyphLine>
        )}
        <p role="status" className={smallText}>
          {updating ? "Updating the cleaned table…" : ""}
        </p>
      </div>
      <p className={`mt-4 max-w-measure-prose ${compactMuted}`}>
        Your file is never changed. Each fix is a step in a view over the original rows, and each one can
        be undone. This browser remembers your choices for this exact file.
      </p>
    </Rail>
  );
}

function Ready({ file }: { file: LoadedFile }) {
  return (
    <div className="flex flex-col gap-32">
      <Rail>
        <div className="flex flex-wrap items-end justify-between gap-16">
          <div className="min-w-0">
            <h1 className="type-display-title break-words">{file.fileName}</h1>
            <p className="type-mono-figure mt-4 text-ink-muted tabular-nums">
              {file.rows === null ? "row count not available" : `${formatCount(file.rows)} rows`} ·{" "}
              {file.columns.length} columns · {formatBytes(file.fileBytes)} · loaded in{" "}
              {formatDuration(file.loadMs)}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-8">
            <RemoveFileButton />
            <FilePicker variant="secondary">Choose another file</FilePicker>
          </div>
        </div>
      </Rail>

      <Cleaning file={file} />

      <MeaningStrip file={file} />

      <JoinStrip file={file} />

      <Rail label="PROFILE">
        <h2 className="type-label mb-16">Types, gaps and a sample</h2>
        <Table label="Column profile" columns={profileColumns} rows={file.columns} rowKey={(row) => row.name} />
        {file.rows === null && (
          <div className="mt-12">
            <GlyphLine status="warning">
              The profile did not finish in time, so column types are shown without statistics.
            </GlyphLine>
          </div>
        )}
      </Rail>

      <Rail label="LOCAL">
        <div className="flex flex-wrap items-center justify-between gap-16 rounded-lg border border-rule p-24">
          <div className="max-w-measure-prose">
            <GlyphLine status="good">
              Read in this tab by DuckDB {file.engineVersion}. Query it as{" "}
              <span className="type-mono-figure text-ink">{file.tableName}</span>.
            </GlyphLine>
            <p className={`mt-4 ${smallText}`}>Ask about it on the Analyst page, or query it yourself.</p>
          </div>
          <ButtonLink href="/sql" size="lg">
            Open SQL Lab
          </ButtonLink>
        </div>
      </Rail>
    </div>
  );
}

export function Real() {
  const session = useDataSession();
  if (session.status === "ready") return <Ready file={session.file} />;
  if (session.status === "idle") return null;

  if (session.status === "error") {
    return (
      <Rail>
        <DropArea className="flex flex-col items-start gap-12 rounded-lg border border-l-4 border-rule-strong border-l-critical bg-surface-inset p-24">
          <h1 className="type-display-title">That file could not be read.</h1>
          <GlyphLine status="critical" className="type-body-compact text-ink-muted">
            {session.fileName}
          </GlyphLine>
          <pre tabIndex={0} className="type-mono-code max-w-full overflow-x-auto rounded-sm bg-surface-sunk p-12 text-ink-muted">
            {session.message}
          </pre>
          <p className={compactMuted}>Nothing was loaded. Check the file, or try a different one.</p>
          <FilePicker>Choose another file</FilePicker>
        </DropArea>
      </Rail>
    );
  }

  const stageNumber = session.stage + 1;
  return (
    <Rail>
      <section aria-labelledby="loading-heading" className="rounded-lg border border-rule bg-surface p-24 shadow-card">
        <h1 id="loading-heading" className="type-display-title break-words">
          Loading {session.fileName}
        </h1>
        <p role="status" className={`mt-8 ${compactMuted}`}>
          Step {stageNumber} of {LOAD_STAGES.length}: {LOAD_STAGES[session.stage]}
        </p>
        <progress
          aria-label="Loading progress"
          value={stageNumber}
          max={LOAD_STAGES.length}
          className="mt-16 h-8 w-full overflow-hidden rounded-pill accent-accent"
        />
        <p className={`mt-8 ${smallText}`}>The file is read in this tab. You can keep using the page.</p>
      </section>
    </Rail>
  );
}
