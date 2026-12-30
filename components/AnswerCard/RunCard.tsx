"use client";

import Link from "next/link";
import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { AgentTimeline } from "@/components/AgentTimeline/AgentTimeline";
import { ResultRows } from "@/components/Screen/ResultRows";
import { compactMuted, GlyphLine, smallText } from "@/components/Screen/parts";
import { tally } from "@/lib/agent/checks";
import { quoted, type NameHint } from "@/lib/agent/names";
import { valuesInBody } from "@/lib/agent/payload";
import type { AgentRun } from "@/lib/agent/run";
import { NAMES_INSTRUCTIONS, NAMES_PROMPT_VERSION, SYSTEM_INSTRUCTIONS } from "@/lib/agent/schema";
import { withReading } from "@/lib/agent/starters";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { addPin } from "@/lib/pins";
import { formatBytes, formatCount, formatDuration } from "@/lib/format";
import { statusGlyph } from "@/lib/status";
import type { Check } from "@/lib/types";
import { AnswerChart } from "./Chart";
import { ShareControls } from "./ShareControls";

type TabId = "answer" | "sql" | "rows" | "sent" | "checks";

const codeWell =
  "type-mono-code max-w-full overflow-x-auto whitespace-pre-wrap break-words rounded-sm border border-rule bg-surface-sunk p-16 text-ink";
const indented = "p-24 gutter:pl-[calc(var(--space-24)+var(--gutter-width)+var(--space-16))]";

const attemptWord = {
  ok: "Ran",
  failed: "Failed in the engine",
  refused: "Refused by the guard",
  "too-large": "Too many rows",
  "timed-out": "Stopped after 10 s",
} as const;

const checkWord: Record<Check["kind"], string> = {
  good: "Passed",
  warning: "Caveat",
  serious: "Problem",
  critical: "Failed",
};

const glyphColor: Record<Check["kind"], string> = {
  good: "text-good",
  warning: "text-warning",
  serious: "text-serious",
  critical: "text-critical",
};

type PickName = (hint: NameHint, name: string) => void;

/** A space at either end of a name does not show, so a name that has one is put in quotation marks. */
const shownName = (name: string) => (name === name.trim() ? name : `“${name}”`);

function namesLead({ column, names, kind, narrowed, total, via }: NameHint) {
  if (kind === "other") return `The model says it is also called ${quoted(via)}. In ${column}:`;
  if (kind === "close") return `${names.length === 1 ? "The closest name" : "The closest names"} in ${column}:`;
  if (kind === "all") return narrowed ? `In the rows that match the rest, ${column} is:` : `${column} holds:`;
  return total === null ? `None of the names read from ${column} is close to it.` : `None of the ${formatCount(total)} names in ${column} is close to it.`;
}

/** What the search missed, and the names the data has. They were found in this tab, after the answer. */
function MissingNames({ hints, asked, onPick }: { hints: readonly NameHint[]; asked: AgentRun["otherNames"]; onPick?: PickName }) {
  return (
    <div className="flex flex-col gap-12 border-t border-rule pt-12">
      {hints.map((hint) => (
        <div key={`${hint.column}-${hint.places[0].start}`} className="flex flex-col gap-8">
          <GlyphLine status="warning" className="type-body-compact text-ink">
            No row has {quoted(hint.searched)} in {hint.column}.
          </GlyphLine>
          <div className="flex flex-wrap items-center gap-8">
            <span className={smallText}>{namesLead(hint)}</span>
            {hint.names.map((name) => (
              <Chip key={name} onClick={onPick ? () => onPick(hint, name) : undefined} aria-disabled={!onPick}>
                {shownName(name)}
              </Chip>
            ))}
          </div>
        </div>
      ))}
      {asked?.status === "asking" && <p className={compactMuted}>Asking the model for other names for it…</p>}
      {asked?.status === "given" && hints.some(({ kind }) => kind === "none") && (
        <p className={compactMuted}>The model was asked for other names for it, and the data has none of them.</p>
      )}
      {asked?.status === "failed" && <p className={compactMuted}>The model could not be asked for other names. {asked.error}</p>}
      <p className={`max-w-measure-prose ${smallText}`}>
        The model is never shown the names in your data, so it had to guess. These were looked up in this tab and not
        sent.
        {asked && " The request for other names is under Sent. It holds your question, the column names and what was searched for."}
        {hints.some(({ names }) => names.length > 0) && " Choosing one runs the same SQL with it, and no model is asked."}
      </p>
    </div>
  );
}

function Answer({ run, onPickRow, onPickName }: { run: AgentRun; onPickRow: (row: number) => void; onPickName?: PickName }) {
  if (!run.answer) return null;
  const fixes = run.fixesApplied;
  const chartTitle = run.reply?.chart ? `${run.reply.chart.y} by ${run.reply.chart.x}` : "";
  return (
    <div className={`grid gap-32 ${run.chart ? "gutter:grid-cols-2" : ""}`}>
      <div className="flex min-w-0 flex-col gap-12">
        <p className="type-display-answer max-w-measure-prose break-words">
          {run.answer.parts.map((part, index) =>
            typeof part === "string" ? (
              <span key={index}>{part}</span>
            ) : (
              <button
                key={index}
                type="button"
                onClick={() => onPickRow(part.row)}
                aria-label={`${part.figure}, show the row behind this figure`}
                className="cursor-pointer border-b-2 border-accent"
              >
                {part.figure}
              </button>
            ),
          )}
        </p>
        <p className={compactMuted}>{run.answer.detail}</p>
        {run.missing.length > 0 && <MissingNames hints={run.missing} asked={run.otherNames} onPick={onPickName} />}
        <p className="type-mono-figure text-ink-muted">
          Source: {run.tablesUsed.join(run.tablesUsed.length > 1 ? " joined with " : ", ")}
        </p>
        <p className="type-mono-figure text-ink-faint tabular-nums">
          {formatDuration(run.ms)} · {run.sent.length === 0 ? "no model asked" : `${formatCount(run.tokens)} tokens · free tier`}
          {run.model ? ` · ${run.model}` : ""}
        </p>
        <div className="border-t border-rule pt-12">
          <GlyphLine status={fixes > 0 ? "good" : "warning"}>
            {fixes > 0
              ? `Computed after ${fixes} ${fixes === 1 ? "fix" : "fixes"}.`
              : "Computed on the values as loaded, with no fixes applied."}{" "}
            <Link href="/dataset" className="underline">
              {fixes > 0 ? "See them" : "See the dataset"}
            </Link>
          </GlyphLine>
        </div>
      </div>
      {run.chart && <AnswerChart spec={run.chart} title={chartTitle} onPickRow={onPickRow} />}
    </div>
  );
}

function Stopped({ run, onAsk }: { run: AgentRun; onAsk?: (question: string) => void }) {
  if (run.status === "running") {
    return (
      <p role="status" className={compactMuted}>
        Working… A free-tier model request can take a minute or more when the model is busy.
      </p>
    );
  }
  if (run.status === "clarify" && run.reply?.clarify) {
    return (
      <div className="flex flex-col gap-8">
        <p className="type-display-answer max-w-measure-prose">{run.reply.clarify.question}</p>
        <div className="flex flex-wrap gap-8">
          {run.reply.clarify.options.map((option) => (
            <Chip key={option} onClick={onAsk ? () => onAsk(withReading(run.question, option)) : undefined} aria-disabled={!onAsk}>
              {option}
            </Chip>
          ))}
        </div>
        <p className={smallText}>
          Nothing was run. Choosing a reading asks again with it added to the question, so the next request says
          which one you meant.
        </p>
      </div>
    );
  }
  if (run.status === "unanswerable" && run.reply?.unanswerable) {
    return (
      <div className="flex flex-col gap-8">
        <p className="type-display-answer max-w-measure-prose">
          This table cannot answer that. Missing: {run.reply.unanswerable.missing}
        </p>
        <div className="flex flex-wrap items-center gap-8">
          <span className={smallText}>Nearest it can answer:</span>
          <Chip onClick={onAsk ? () => onAsk(run.reply?.unanswerable?.nearest ?? "") : undefined} aria-disabled={!onAsk}>
            {run.reply.unanswerable.nearest}
          </Chip>
        </div>
        <p className={smallText}>No SQL was written and nothing was run.</p>
      </div>
    );
  }
  return (
    <GlyphLine status="critical" className="type-body-compact text-ink-muted">
      <span className="font-medium text-ink">Not answered.</span> {run.error}
    </GlyphLine>
  );
}

/** Says what a shared answer is, and what this tab can and cannot vouch for. */
function FromLink({ shared }: { shared: NonNullable<AgentRun["shared"]> }) {
  return (
    <div className="flex flex-col gap-8 border-b border-rule bg-bg px-16 py-16 gutter:px-24">
      <GlyphLine status={shared.matches ? "good" : "serious"} glyph={shared.matches ? undefined : "✕"} className="type-body-compact text-ink">
        {shared.matches
          ? "Computed again in this tab, with the same result the link was made with."
          : "Computed again in this tab, and the result is not the one the link was made with. Don't rely on what you were told it says."}
      </GlyphLine>
      {shared.leftOut > 0 && (
        <GlyphLine status="warning">
          The link names {shared.leftOut} {shared.leftOut === 1 ? "fix" : "fixes"} this file has no use for, so{" "}
          {shared.leftOut === 1 ? "it was" : "they were"} left out.
        </GlyphLine>
      )}
      <p className={`max-w-measure-prose ${smallText}`}>
        Whoever made the link wrote the question and the SQL. This tab can show that the SQL gives this result, not that
        it answers the question. Read it under SQL.
      </p>
    </div>
  );
}

/** Says that a person changed the SQL, and where, so the answer is not taken for the model's own. */
function FromChoice({ picked }: { picked: AgentRun["picked"] }) {
  return (
    <div className="flex flex-col gap-8 border-b border-rule bg-bg px-16 py-16 gutter:px-24">
      {picked.map(({ column, name, searched }) => (
        <GlyphLine key={`${column}-${name}`} status="good" className="type-body-compact text-ink">
          You chose {quoted([name])} for {column}, in place of {quoted(searched)}.
        </GlyphLine>
      ))}
      <p className={`max-w-measure-prose ${smallText}`}>
        The rest of the SQL is as the model wrote it. The earlier answer, which found nothing, stays below.
      </p>
    </div>
  );
}

function SentPanel({ run }: { run: AgentRun }) {
  const resultValues = run.result?.rows.flat() ?? [];
  const askedNames = run.sent.some(({ purpose }) => purpose === "names");
  if (run.sent.length === 0) {
    return (
      <p className={compactMuted}>
        {run.picked.length > 0
          ? "Nothing was sent, and the name you chose was not either. The SQL ran here with it, and no model was asked. What the question sent is under Sent in the earlier answer."
          : "Nothing was sent. This answer came from a link, so its SQL ran here and no model was asked."}
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-16">
      <p className={compactMuted}>
        Column names and types go out. No row values do. Each body below is the exact text this tab sent.
      </p>
      {run.sent.map((record, index) => {
        const leaked = valuesInBody(String(record.body), resultValues, run.missing.flatMap(({ searched }) => searched));
        return (
          <section key={record.at + index} className="flex flex-col gap-8">
            <h3 className="type-label text-ink-muted">
              Request {index + 1} of {run.sent.length} · {record.purpose} ·{" "}
              <span className="type-mono-figure text-ink tabular-nums">{formatCount(record.bytes)} bytes</span>
            </h3>
            {leaked.length > 0 && (
              <GlyphLine status="critical" className="type-body-compact text-ink">
                This request contains values from the data: {leaked.join(", ")}. That is a bug, and it should
                be reported.
              </GlyphLine>
            )}
            <pre tabIndex={0} className={codeWell}>
              {String(record.body)}
            </pre>
          </section>
        );
      })}
      <p className={smallText}>
        Our server forwards each body unchanged as the user message to {run.model ?? "the model"}, with fixed
        instructions ({run.promptVersion ?? "plan-v1"}{askedNames && `, and ${NAMES_PROMPT_VERSION} for other names`}) as a
        separate system message. The written answer is made in this tab, so no request carries the result.
      </p>
      <details className="flex flex-col gap-8">
        <summary className="type-label cursor-pointer text-ink-muted">Show the instructions</summary>
        <pre tabIndex={0} className={`${codeWell} mt-8`}>
          {SYSTEM_INSTRUCTIONS}
          {askedNames && `\n\n${NAMES_PROMPT_VERSION}\n\n${NAMES_INSTRUCTIONS}`}
        </pre>
      </details>
      <p className={smallText}>
        Requests on the free tier may be used by the model provider to improve its products.
      </p>
    </div>
  );
}

function SqlPanel({ run }: { run: AgentRun }) {
  if (run.attempts.length === 0) return <p className={compactMuted}>No SQL was run for this question.</p>;
  return (
    <ol className="flex flex-col gap-16">
      {run.attempts.map((attempt, index) => (
        <li key={index} className="flex flex-col gap-8">
          <GlyphLine status={attempt.status === "ok" ? "good" : "critical"} className="type-label text-ink-muted">
            Attempt {index + 1}: {attemptWord[attempt.status]} · {formatDuration(attempt.ms)}
          </GlyphLine>
          <pre tabIndex={0} className={codeWell}>
            {attempt.sql}
          </pre>
          {attempt.error && <pre className={`${codeWell} text-ink-muted`}>{attempt.error}</pre>}
        </li>
      ))}
    </ol>
  );
}

function ChecksPanel({ checks }: { checks: readonly Check[] }) {
  return (
    <ul className="flex flex-col gap-8">
      {checks.map((check, index) => (
        <li key={`${check.label}-${index}`}>
          <GlyphLine status={check.kind} className="type-body-compact">
            <span className="font-medium text-ink-muted">{checkWord[check.kind]}</span>{" "}
            <span className="text-ink">{check.label}.</span> <span className="text-ink-muted">{check.detail}</span>
          </GlyphLine>
        </li>
      ))}
    </ul>
  );
}

function ChecksLabel({ checks }: { checks: readonly Check[] }) {
  const { passed, caveats } = tally(checks);
  const worst = checks.find(({ kind }) => kind !== "good")?.kind ?? "warning";
  return (
    <>
      Checks {passed}
      <span aria-hidden="true" className="text-good">
        {statusGlyph.good}
      </span>
      <span className="sr-only"> passed</span>
      {caveats > 0 && (
        <>
          {" "}
          {caveats}
          <span aria-hidden="true" className={glyphColor[worst]}>
            {statusGlyph[worst]}
          </span>
          <span className="sr-only"> to note</span>
        </>
      )}
    </>
  );
}

export function RunCard({ run, onAsk, onPickName }: { run: AgentRun; onAsk?: (question: string) => void; onPickName?: PickName }) {
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  const [pinned, setPinned] = useState(false);
  const pinnable = run.status === "answered" && run.chart && run.reply?.chart && run.sql && run.datasetHash;
  const pin = async () => {
    if (!run.reply?.chart || !run.sql || !run.datasetHash) return;
    setPinned(await addPin(run.datasetHash, { question: run.question, sql: run.sql, chart: run.reply.chart, source: "analyst" }));
  };
  const answered = run.status === "answered";
  const sentBytes = run.sent.reduce((sum, record) => sum + record.bytes, 0);
  const tabs: { id: TabId; label: ReactNode }[] = [
    ...(answered ? [{ id: "answer" as const, label: "Answer" }] : []),
    { id: "sql", label: run.attempts.length > 1 ? `SQL ${run.attempts.length} attempts` : "SQL" },
    ...(run.result ? [{ id: "rows" as const, label: `Rows ${formatCount(run.result.rows.length)}` }] : []),
    { id: "sent", label: `Sent ${formatBytes(sentBytes)}` },
    ...(answered ? [{ id: "checks" as const, label: <ChecksLabel checks={run.checks} /> }] : []),
  ];
  const [chosen, setChosen] = useState<TabId>("answer");
  const [currentRow, setCurrentRow] = useState<number | null>(null);
  const tab = tabs.some((item) => item.id === chosen) ? chosen : (tabs[0]?.id ?? "sql");

  const pickRow = (row: number) => {
    setCurrentRow(row);
    setChosen("rows");
    // The rows open below the figure, so focus follows them there.
    panel.current?.focus();
  };

  /** Arrow keys, Home and End move between tabs, and Tab goes on to the panel, as in any tab list. */
  const moveTab = (event: KeyboardEvent) => {
    const at = tabs.findIndex((item) => item.id === tab);
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: tabs.length - 1 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    const next = tabs[(to + tabs.length) % tabs.length];
    setChosen(next.id);
    document.getElementById(`${id}-tab-${next.id}`)?.focus();
  };

  return (
    <article aria-label={run.question} className="overflow-hidden rounded-card border border-rule bg-surface shadow-card">
      <div className="flex flex-wrap items-baseline justify-between gap-x-24 gap-y-8 border-b border-rule px-16 py-16 gutter:px-24">
        <h2 className={`min-w-0 break-words ${compactMuted}`}>{run.question}</h2>
        <div className="flex flex-wrap items-center gap-16">
          <span className="type-mono-figure text-ink-faint tabular-nums">
            {formatDuration(run.ms)} · {formatCount(run.tokens)} tokens{run.model ? ` · ${run.model}` : ""}
          </span>
          {pinnable && (
            <Button size="sm" aria-pressed={pinned} onClick={() => void pin()}>
              {pinned ? "Pinned" : "Pin chart"}
            </Button>
          )}
        </div>
      </div>
      {answered && <ShareControls run={run} />}
      {run.shared && <FromLink shared={run.shared} />}
      {run.picked.length > 0 && <FromChoice picked={run.picked} />}

      {run.steps.length > 0 && <AgentTimeline steps={run.steps} />}

      <div className={indented}>
        {answered ? <Answer run={run} onPickRow={pickRow} onPickName={onPickName} /> : <Stopped run={run} onAsk={onAsk} />}
      </div>

      {run.status !== "running" && (
        <>
          <div role="tablist" aria-label="Receipts" onKeyDown={moveTab} className="flex flex-wrap border-t border-rule bg-bg px-16 gutter:px-24">
            {tabs.map((item) => {
              const selected = item.id === tab;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  id={`${id}-tab-${item.id}`}
                  aria-selected={selected}
                  aria-controls={`${id}-panel`}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => setChosen(item.id)}
                  className={`type-mono-tab cursor-pointer border-b-2 px-12 py-12 pointer-coarse:min-h-target-min ${
                    selected ? "border-accent text-ink" : "border-transparent font-normal text-ink-muted"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
          <div ref={panel} id={`${id}-panel`} role="tabpanel" tabIndex={-1} aria-labelledby={`${id}-tab-${tab}`} className={indented}>
            {tab === "answer" && (
              <p className={`max-w-measure-prose ${compactMuted}`}>
                Click any underlined figure to jump to the row behind it. The checks that ran on this result are
                under Checks, and every request this question sent is under Sent.
              </p>
            )}
            {tab === "sql" && <SqlPanel run={run} />}
            {tab === "rows" && run.result && (
              <ResultRows result={run.result} label="Rows behind the answer" currentRow={currentRow} />
            )}
            {tab === "sent" && <SentPanel run={run} />}
            {tab === "checks" && <ChecksPanel checks={run.checks} />}
          </div>
        </>
      )}
    </article>
  );
}
