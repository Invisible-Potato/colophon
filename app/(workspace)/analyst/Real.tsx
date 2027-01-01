"use client";

import { useEffect, useState, type FormEvent } from "react";
import { peekDraft, takeDraft } from "@/lib/handoff";
import { RunCard } from "@/components/AnswerCard/RunCard";
import { Rail, smallText } from "@/components/Screen/parts";
import { useDataSession } from "@/components/Screen/SampleState";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { contextFor } from "@/lib/agent/context";
import { askWithName, type NameHint } from "@/lib/agent/names";
import { findNames } from "@/lib/agent/other-names";
import { askQuestion, postToRoute, type AgentRun, type AskContext } from "@/lib/agent/run";
import { MAX_QUESTION_CHARS, type NamesResponse } from "@/lib/agent/schema";
import { buildStarters } from "@/lib/agent/starters";
import { parseSql, runSql, type LoadedFile } from "@/lib/duck/session";
import { formatCount } from "@/lib/format";
import { statusGlyph } from "@/lib/status";
import { BeforeAsking } from "./BeforeAsking";

const isNumber = (type: string) => /^(U?TINYINT|U?SMALLINT|U?INTEGER|U?BIGINT|U?HUGEINT|FLOAT|DOUBLE|DECIMAL)/i.test(type);

const intentMark = { clarify: { mark: statusGlyph.warning, tone: "text-warning", word: "should ask" }, unanswerable: { mark: statusGlyph.critical, tone: "text-critical", word: "should refuse" } } as const;

/** What a screen reader hears when a question finishes, since the card appears without moving focus. */
function outcomeOf(run: AgentRun | undefined) {
  switch (run?.status) {
    case "answered":
      return `Answered. ${run.answer?.text ?? ""}${run.missing.some(({ names }) => names.length > 0) ? " Names from your data are offered instead." : ""}`;
    case "clarify":
      return `It asks which you mean: ${run.reply?.clarify?.question ?? ""}`;
    case "unanswerable":
      return `This table cannot answer that. Missing: ${run.reply?.unanswerable?.missing ?? ""}`;
    case "failed":
      return `Not answered. ${run.error ?? ""}`;
    default:
      return "";
  }
}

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

  const show = (run: AgentRun) => setRuns((all) => [run, ...all.filter((item) => item.id !== run.id)]);

  /** The answer is already on the page. When it found nothing, the names the data has are added to its card. */
  async function offer(run: AgentRun, context: AskContext) {
    const update = (next: AgentRun) => setRuns((all) => all.map((item) => (item.id === next.id ? next : item)));
    // The lookup is an extra. If the engine cannot do it, the answer stands as it is.
    await findNames(run, context, { run: runSql, parse: parseSql, post: (body) => postToRoute<NamesResponse>(body) }, update).catch(() => undefined);
  }

  async function ask(text: string) {
    const trimmed = text.trim();
    if (!trimmed || busy) return;
    setQuestion(trimmed);
    const context = contextFor(file);
    await offer(await askQuestion(trimmed, context, { post: (body) => postToRoute(body), run: runSql }, show), context);
  }

  async function pickName(from: AgentRun, hint: NameHint, name: string) {
    const context = contextFor(file);
    await offer(await askWithName(from, hint, name, context, { run: runSql }, show), context);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void ask(question);
  }

  return (
    <div className="flex flex-col gap-32">
      <h1 className="sr-only">Analyst</h1>
      <p role="status" className="sr-only">
        {outcomeOf(runs[0])}
      </p>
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

      {runs.length === 0 && <BeforeAsking file={file} />}

      {runs.map((run) => (
        <RunCard
          key={run.id}
          run={run}
          onAsk={busy ? undefined : (text) => void ask(text)}
          onPickName={busy || run.otherNames?.status === "asking" ? undefined : (hint, name) => void pickName(run, hint, name)}
        />
      ))}
    </div>
  );
}

export function Real() {
  const session = useDataSession();
  return session.status === "ready" ? <Ask file={session.file} /> : null;
}
