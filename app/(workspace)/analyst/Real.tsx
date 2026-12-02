"use client";

import { useEffect, useState, type FormEvent } from "react";
import { peekDraft, takeDraft } from "@/lib/handoff";
import { RunCard } from "@/components/AnswerCard/RunCard";
import { Rail, smallText } from "@/components/Screen/parts";
import { useDataSession } from "@/components/Screen/SampleState";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { confirmedSemantics, unconfirmedColumns } from "@/lib/agent/meanings";
import { askQuestion, postToRoute, type AgentRun, type AskContext } from "@/lib/agent/run";
import { MAX_QUESTION_CHARS } from "@/lib/agent/schema";
import { buildStarters } from "@/lib/agent/starters";
import { runSql, type LoadedFile } from "@/lib/duck/session";
import { formatCount } from "@/lib/format";

const isNumber = (type: string) => /^(U?TINYINT|U?SMALLINT|U?INTEGER|U?BIGINT|U?HUGEINT|FLOAT|DOUBLE|DECIMAL)/i.test(type);

/** Built from the loaded file. Only names, types, the confirmed key and confirmed meanings reach a request. */
function contextFor(file: LoadedFile): AskContext {
  const names = file.columns.map(({ name }) => name);
  const second = file.second?.status === "ready" && file.second.key ? file.second : null;
  const fixesApplied = file.cleaning.fixes.filter((fix) => fix.state === "applied").length;
  return {
    tables: [
      { name: file.tableName, columns: file.columns.map(({ name, type }) => ({ name, type })) },
      ...(second ? [{ name: second.tableName, columns: second.columns.map(({ name, type }) => ({ name, type })) }] : []),
    ],
    join: second?.key ?? null,
    semantics: confirmedSemantics(file.meanings, names),
    profile: file.columns,
    fixes: file.cleaning.fixes,
    unconfirmed: unconfirmedColumns(file.meanings, names),
    joinStats: second?.stats ?? null,
    datasetHash: file.datasetHash,
    datasetOrigin: file.origin,
    recipeId: fixesApplied > 0 ? file.cleaning.recipeId : null,
    fixesApplied,
  };
}

const intentMark = { clarify: { mark: "⚠", tone: "text-warning", word: "should ask" }, unanswerable: { mark: "✕", tone: "text-critical", word: "should refuse" } } as const;

function Ask({ file }: { file: LoadedFile }) {
  // A question handed over from the Pivot page waits here, unsent, until the user asks.
  const [question, setQuestion] = useState(() => peekDraft("question")?.text ?? "");
  useEffect(() => {
    takeDraft("question");
  }, []);
  const [runs, setRuns] = useState<AgentRun[]>([]);
  const busy = runs[0]?.status === "running";
  const remaining = runs.find((run) => run.remaining !== null)?.remaining ?? null;
  const second = file.second?.status === "ready" && file.second.key ? file.second : null;
  const starters = buildStarters(
    file.columns,
    second ? { numeric: second.columns.find(({ type }) => isNumber(type))?.name ?? null, key: second.key?.left_column ?? "" } : null,
  );

  async function ask(text: string) {
    const trimmed = text.trim();
    if (!trimmed || busy) return;
    setQuestion(trimmed);
    const show = (run: AgentRun) => setRuns((all) => [run, ...all.filter((item) => item.id !== run.id)]);
    await askQuestion(trimmed, contextFor(file), { post: postToRoute, run: runSql }, show);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void ask(question);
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
              placeholder="Type a question, or start from one below"
              className="type-body min-h-48 min-w-0 flex-[1_1_var(--sidebar-width)] rounded-sm border border-rule-strong bg-surface px-16 text-ink placeholder:text-ink-faint"
            />
            <Button type="submit" variant="primary" size="lg" aria-disabled={busy || !question.trim()}>
              {busy ? "Asking…" : "Ask"}
            </Button>
          </div>
          <div className="flex flex-wrap gap-8">
            {starters.map((starter) => (
              <Chip key={starter.text} onClick={() => setQuestion(starter.text)}>
                {starter.intent !== "answer" && (
                  <>
                    <span aria-hidden="true" className={`mr-4 ${intentMark[starter.intent].tone}`}>
                      {intentMark[starter.intent].mark}
                    </span>
                    <span className="sr-only">{intentMark[starter.intent].word}: </span>
                  </>
                )}
                {starter.text}
              </Chip>
            ))}
          </div>
          <p className={smallText}>
            Five starters built from your column names: three the data should answer, one that should make it ask,
            one it should not be able to answer. What it actually does is the test. Your question and the column
            names are sent when you ask; rows stay in this tab.
            {second && ` Questions can use ${file.tableName} and ${second.tableName}, joined on the key you confirmed.`}
            {remaining !== null && ` ${formatCount(remaining)} model requests left today.`}
          </p>
        </form>
      </Rail>

      {runs.map((run) => (
        <RunCard key={run.id} run={run} onAsk={busy ? undefined : (text) => void ask(text)} />
      ))}
    </div>
  );
}

export function Real() {
  const session = useDataSession();
  return session.status === "ready" ? <Ask file={session.file} /> : null;
}
