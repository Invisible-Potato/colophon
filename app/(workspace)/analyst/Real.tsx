"use client";

import { useState, type FormEvent } from "react";
import { RunCard } from "@/components/AnswerCard/RunCard";
import { Rail, smallText } from "@/components/Screen/parts";
import { useDataSession } from "@/components/Screen/SampleState";
import { Button } from "@/components/ui/Button";
import { askQuestion, postToRoute, type AgentRun } from "@/lib/agent/run";
import { MAX_QUESTION_CHARS } from "@/lib/agent/schema";
import { runSql, type LoadedFile } from "@/lib/duck/session";
import { formatCount } from "@/lib/format";

function Ask({ file }: { file: LoadedFile }) {
  const [question, setQuestion] = useState("");
  const [runs, setRuns] = useState<AgentRun[]>([]);
  const busy = runs[0]?.status === "running";
  const remaining = runs.find((run) => run.remaining !== null)?.remaining ?? null;

  async function submit(event: FormEvent) {
    event.preventDefault();
    const text = question.trim();
    if (!text || busy) return;
    const fixesApplied = file.cleaning.fixes.filter((fix) => fix.state === "applied").length;
    const context = {
      table: file.tableName,
      // Only names and types reach the payload builder. The profile and fixes stay for the checks.
      columns: file.columns.map(({ name, type }) => ({ name, type })),
      profile: file.columns,
      fixes: file.cleaning.fixes,
      datasetHash: file.datasetHash,
      recipeId: fixesApplied > 0 ? file.cleaning.recipeId : null,
      fixesApplied,
    };
    const show = (run: AgentRun) => setRuns((all) => [run, ...all.filter((item) => item.id !== run.id)]);
    await askQuestion(text, context, { post: postToRoute, run: runSql }, show);
  }

  return (
    <div className="flex flex-col gap-32">
      <h1 className="sr-only">Analyst</h1>
      <Rail>
        <form onSubmit={submit} className="flex flex-col gap-12">
          <label htmlFor="question" className="type-display-title">
            Ask the data a question.
          </label>
          <div className="flex flex-wrap items-start gap-12">
            <input
              id="question"
              type="text"
              value={question}
              maxLength={MAX_QUESTION_CHARS}
              onChange={(event) => setQuestion(event.target.value)}
              placeholder={`For example: which values in ${file.columns[0]?.name ?? "a column"} appear most often?`}
              className="type-body min-h-48 min-w-0 flex-[1_1_var(--sidebar-width)] rounded-sm border border-rule-strong bg-surface px-16 text-ink placeholder:text-ink-faint"
            />
            <Button type="submit" variant="primary" size="lg" aria-disabled={busy || !question.trim()}>
              {busy ? "Asking…" : "Ask"}
            </Button>
          </div>
          <p className={smallText}>
            Asking about <span className="type-mono-figure">{file.tableName}</span>. Your question and the column
            names are sent when you ask. Rows stay in this tab.
            {remaining !== null && ` ${formatCount(remaining)} model requests left today.`}
          </p>
        </form>
      </Rail>

      {runs.map((run) => (
        <RunCard key={run.id} run={run} />
      ))}
    </div>
  );
}

export function Real() {
  const session = useDataSession();
  return session.status === "ready" ? <Ask file={session.file} /> : null;
}
