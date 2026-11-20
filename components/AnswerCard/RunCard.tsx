"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { AgentTimeline } from "@/components/AgentTimeline/AgentTimeline";
import { ResultRows } from "@/components/Screen/ResultRows";
import { compactMuted, GlyphLine, smallText } from "@/components/Screen/parts";
import type { AgentRun } from "@/lib/agent/run";
import { SYSTEM_INSTRUCTIONS } from "@/lib/agent/schema";
import { formatBytes, formatCount, formatDuration } from "@/lib/format";

type TabId = "sql" | "rows" | "sent";

const codeWell =
  "type-mono-code max-w-full overflow-x-auto whitespace-pre-wrap break-words rounded-sm border border-rule bg-surface-sunk p-16 text-ink";

const attemptWord = { ok: "Ran", failed: "Failed in the engine", refused: "Refused by the guard", "too-large": "Too many rows", "timed-out": "Stopped after 10 s" } as const;

function Summary({ run }: { run: AgentRun }) {
  if (run.status === "running") {
    return (
      <p role="status" className={compactMuted}>
        Working… A free-tier model request can take a minute or more when the model is busy.
      </p>
    );
  }
  if (run.status === "failed") {
    return (
      <GlyphLine status="critical" className="type-body-compact text-ink-muted">
        <span className="font-medium text-ink">Not answered.</span> {run.error}
      </GlyphLine>
    );
  }
  if (run.status === "clarify" && run.reply?.clarify) {
    return (
      <div className="flex flex-col gap-8">
        <p className="type-display-answer max-w-measure-prose">{run.reply.clarify.question}</p>
        <ul className="flex flex-wrap gap-8">
          {run.reply.clarify.options.map((option) => (
            <li key={option} className="type-body-compact rounded-pill border border-rule-strong px-12 py-4 text-ink">
              {option}
            </li>
          ))}
        </ul>
        <p className={smallText}>Nothing was run. Ask again with the reading you mean.</p>
      </div>
    );
  }
  if (run.status === "unanswerable" && run.reply?.unanswerable) {
    return (
      <div className="flex flex-col gap-8">
        <p className="type-display-answer max-w-measure-prose">
          This table cannot answer that. Missing: {run.reply.unanswerable.missing}
        </p>
        <p className={compactMuted}>Nearest it can answer: {run.reply.unanswerable.nearest}</p>
        <p className={smallText}>No SQL was written and nothing was run.</p>
      </div>
    );
  }
  const rows = run.result?.rows.length ?? 0;
  return (
    <div className="flex flex-col gap-8">
      <GlyphLine status="good" className="type-body-compact text-ink">
        {formatCount(rows)} {rows === 1 ? "row" : "rows"} from <span className="type-mono-figure">{run.table}</span>,
        computed{" "}
        {run.fixesApplied === 0
          ? "on the values as loaded, with no fixes applied"
          : `after ${run.fixesApplied} ${run.fixesApplied === 1 ? "fix" : "fixes"}`}
        .{" "}
        <Link href="/dataset" className="underline">
          See the dataset
        </Link>
      </GlyphLine>
      <p className={smallText}>The written answer, its checks and a chart are not built yet. The rows below are the result.</p>
    </div>
  );
}

function SentPanel({ run }: { run: AgentRun }) {
  return (
    <div className="flex flex-col gap-16">
      <p className={compactMuted}>
        Column names and types go out. No row values do. Each body below is the exact text this tab sent.
      </p>
      {run.sent.map((record, index) => (
        <section key={record.at + index} className="flex flex-col gap-8">
          <h3 className="type-label text-ink-muted">
            Request {index + 1} of {run.sent.length} · {record.purpose} ·{" "}
            <span className="type-mono-figure text-ink tabular-nums">{formatCount(record.bytes)} bytes</span>
          </h3>
          <pre tabIndex={0} className={codeWell}>
            {String(record.body)}
          </pre>
        </section>
      ))}
      <p className={smallText}>
        Our server forwards each body unchanged as the user message to {run.model ?? "the model"}, with fixed
        instructions ({run.promptVersion ?? "plan-v1"}) as a separate system message.
      </p>
      <details className="flex flex-col gap-8">
        <summary className="type-label cursor-pointer text-ink-muted">Show the instructions</summary>
        <pre tabIndex={0} className={`${codeWell} mt-8`}>
          {SYSTEM_INSTRUCTIONS}
        </pre>
      </details>
      <p className={smallText}>
        Requests on the free tier may be used by the model provider to improve its products. Add your own key to
        change that.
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

export function RunCard({ run }: { run: AgentRun }) {
  const id = useId();
  const tabs: { id: TabId; label: string }[] = [
    { id: "sql", label: run.attempts.length > 1 ? `SQL ${run.attempts.length} attempts` : "SQL" },
    ...(run.result ? [{ id: "rows" as const, label: `Rows ${formatCount(run.result.rows.length)}` }] : []),
    { id: "sent", label: `Sent ${formatBytes(run.sent.reduce((sum, record) => sum + record.bytes, 0))}` },
  ];
  const [chosen, setChosen] = useState<TabId>("sql");
  const tab = tabs.some((item) => item.id === chosen) ? chosen : "sql";

  return (
    <article aria-label={run.question} className="overflow-hidden rounded-card border border-rule bg-surface shadow-card">
      <div className="flex flex-wrap items-baseline justify-between gap-x-24 gap-y-8 border-b border-rule px-16 py-16 gutter:px-24">
        <h2 className={`min-w-0 break-words ${compactMuted}`}>{run.question}</h2>
        <span className="type-mono-figure text-ink-faint tabular-nums">
          {formatDuration(run.ms)} · {formatCount(run.tokens)} tokens{run.model ? ` · ${run.model}` : ""}
        </span>
      </div>

      {run.steps.length > 0 && <AgentTimeline steps={run.steps} />}

      <div className="p-24 gutter:pl-[calc(var(--space-24)+var(--gutter-width)+var(--space-16))]">
        <Summary run={run} />
      </div>

      {run.status !== "running" && (
        <>
          <div role="tablist" aria-label="Receipts" className="flex flex-wrap border-t border-rule bg-bg px-16 gutter:px-24">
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
          <div
            id={`${id}-panel`}
            role="tabpanel"
            aria-labelledby={`${id}-tab-${tab}`}
            className="p-24 gutter:pl-[calc(var(--space-24)+var(--gutter-width)+var(--space-16))]"
          >
            {tab === "sql" && <SqlPanel run={run} />}
            {tab === "rows" && run.result && <ResultRows result={run.result} label="Rows behind the answer" />}
            {tab === "sent" && <SentPanel run={run} />}
          </div>
        </>
      )}
    </article>
  );
}
