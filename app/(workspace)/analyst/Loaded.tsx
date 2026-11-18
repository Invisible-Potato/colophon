"use client";

import { useState } from "react";
import { AnswerCard } from "@/components/AnswerCard/AnswerCard";
import { PendingButton } from "@/components/Screen/PendingButton";
import { compactMuted, Rail, smallText } from "@/components/Screen/parts";
import { ButtonLink } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { sampleQuestion, sampleStarters } from "@/lib/sample/analyst";

const outcomeCard = "overflow-hidden rounded-card border border-rule-strong bg-surface shadow-card";
const askNote = "Asking arrives with the Analyst. The card below is an example.";

function StoppedHeader({ question, detail, time }: { question: string; detail: string; time: string }) {
  return (
    <>
      <h2 className={`border-b border-rule px-24 py-16 ${compactMuted}`}>{question}</h2>
      <div className="grid grid-cols-[var(--gutter-width)_minmax(0,1fr)_auto] items-baseline gap-16 border-b border-rule px-24 py-16">
        <span className="type-mono-figure text-ink-faint">1–2</span>
        <span className={compactMuted}>{detail}</span>
        <span className="type-mono-figure text-right text-ink-faint tabular-nums">{time}</span>
      </div>
    </>
  );
}

export function Loaded() {
  const [question, setQuestion] = useState(sampleQuestion);
  const [reading, setReading] = useState("Total volume traded");

  return (
    <div className="flex flex-col gap-32">
      <h1 className="sr-only">Analyst</h1>
      <Rail>
        <div className="flex flex-col gap-12">
          <label htmlFor="question" className="type-display-title">
            Ask the data a question.
          </label>
          <div className="flex flex-wrap items-start gap-12">
            <input
              id="question"
              type="text"
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              className="type-body min-h-48 min-w-0 flex-[1_1_var(--sidebar-width)] rounded-sm border border-rule-strong bg-surface px-16 text-ink"
            />
            <PendingButton variant="primary" size="lg" note={askNote}>
              Ask
            </PendingButton>
          </div>
          <div className="flex flex-wrap gap-8">
            {sampleStarters.map((starter) => (
              <Chip key={starter.text} onClick={() => setQuestion(starter.text)}>
                {starter.mark && (
                  <span
                    aria-hidden="true"
                    className={`mr-4 ${starter.tone === "warning" ? "text-warning" : "text-critical"}`}
                  >
                    {starter.mark}
                  </span>
                )}
                {starter.text}
              </Chip>
            ))}
          </div>
          <p className={smallText}>
            Five starters: three the data answers, one it has to ask about, one it cannot answer. The last
            two are the point.
          </p>
        </div>
      </Rail>

      <AnswerCard />

      <article className={outcomeCard}>
        <StoppedHeader
          question="Which market is the biggest?"
          detail={'Understood, then stopped: "biggest" has two readings in this data'}
          time="380 ms"
        />
        <div className="grid gap-12 p-24 gutter:grid-cols-[var(--gutter-width)_minmax(0,1fr)] gutter:gap-16">
          <span className="type-mono-figure text-warning">
            <span aria-hidden="true">⚠ </span>
            <span className="sr-only">Needs a choice</span>
          </span>
          <div className="flex flex-col gap-12">
            <p className="type-display-answer max-w-measure-prose">
              Biggest by what: total volume traded, or number of commodities reported?
            </p>
            <div className="flex flex-wrap gap-8">
              {["Total volume traded", "Number of commodities"].map((option) => (
                <Chip key={option} selected={reading === option} onClick={() => setReading(option)}>
                  {option}
                </Chip>
              ))}
            </div>
            <p className={`max-w-measure-prose ${compactMuted}`}>
              Guessing here is a common cause of confidently wrong answers. Refusal correctness is a
              reported metric on the evaluation page.
            </p>
          </div>
        </div>
      </article>

      <article className={outcomeCard}>
        <StoppedHeader
          question="Does rainfall explain the price spike?"
          detail="Checked the schema before planning. No SQL was written and nothing was run"
          time="240 ms"
        />
        <div className="grid gap-12 p-24 gutter:grid-cols-[var(--gutter-width)_minmax(0,1fr)] gutter:gap-16">
          <span className="type-mono-figure text-critical">
            <span aria-hidden="true">✕ </span>
            <span className="sr-only">Cannot answer</span>
          </span>
          <div className="flex flex-col gap-12">
            <p className="type-display-answer max-w-measure-prose">
              This dataset cannot answer that. There is no rainfall column, only prices, dates, markets and
              commodities.
            </p>
            <div className="flex flex-wrap items-center gap-8">
              <span className={smallText}>Nearest it can answer:</span>
              <Chip onClick={() => setQuestion("When did prices spike, and in which months?")}>
                When did prices spike, and in which months?
              </Chip>
            </div>
          </div>
        </div>
      </article>

      <div className="border-t border-rule pt-24">
        <Rail>
          <div className="flex flex-wrap items-center justify-between gap-16">
            <p className={`max-w-measure-prose ${compactMuted}`}>
              Pin a chart to send it to your Dashboard, or ask a follow-up. The next question keeps this
              result in context.
            </p>
            <ButtonLink href="/dashboard" size="lg">
              Go to Dashboard
            </ButtonLink>
          </div>
        </Rail>
      </div>
    </div>
  );
}
