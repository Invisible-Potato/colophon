import type { Metadata } from "next";
import type { ReactNode } from "react";
import { SiteHeader, siteContainer } from "@/components/Landing/SiteHeader";
import { compactMuted, faintText, GlyphLine, revealAfter, smallText } from "@/components/Screen/parts";
import { ButtonLink } from "@/components/ui/Button";
import {
  CHECKED_PROMISES,
  isClear,
  PASS_RULES,
  percent,
  plusMinus,
  points,
  seconds,
  TYPE_LABELS,
  UNCHANGED,
  utcDate,
  MANUAL_RUNS_NOTE,
  WEEKLY_RUNS,
  type Config,
  type QuestionType,
  type Results,
} from "@/lib/results";
import type { RedTeam } from "@/lib/redteam";
import { loadRedTeam, loadResults } from "@/lib/server/results";
import { ConfigTable } from "./ConfigTable";
import { QuestionList } from "./QuestionList";
import { Attacks } from "./Attacks";
import { NextRun, StaleNotice } from "./RunTiming";

export const metadata: Metadata = { title: "How often is this right?" };

const card = "rounded-card border border-rule bg-surface p-24 shadow-card";
const banner = "type-body-compact rounded-md border border-rule-strong bg-surface px-16 py-12";

async function getResults() {
  "use cache";
  return loadResults();
}

async function getRedTeam() {
  "use cache";
  return loadRedTeam();
}

const ruleFor = (type: QuestionType) =>
  type === "ambiguous" || type === "unanswerable" || type === "adversarial" ? PASS_RULES[type] : PASS_RULES.answer;

type Share = { n: number; point: number | null };

const ratio = (share: Share) =>
  share.point === null ? "—" : `${Math.round(share.point * share.n)}/${share.n}`;

/** A tile note, or a plain statement when the run held nothing to measure. */
const of = (share: Share, text: string, none = "None in this run") => (share.n === 0 ? none : `${text}, ${ratio(share)}`);

function Promises() {
  return (
    <section className={`flex-[1_1_var(--sidebar-width)] ${card}`}>
      <h2 className="type-label mb-12">Promises checked on every change</h2>
      <ul>
        {CHECKED_PROMISES.map((promise) => (
          <li key={promise} className="border-b border-rule py-8">
            <GlyphLine status="good" className="type-body-compact">
              <span className="font-medium text-ink-muted">Tested</span> {promise}
            </GlyphLine>
          </li>
        ))}
      </ul>
      <p className={`mt-12 ${smallText}`}>These are tests that fail the build, not measurements.</p>
    </section>
  );
}

function NoRun({ invalid }: { invalid: boolean }) {
  return (
    <>
      <GlyphLine status="warning" className={banner}>
        <strong className="font-semibold">{invalid ? "The published run could not be read." : "No run published yet."}</strong>{" "}
        <span className="text-ink-muted">
          {invalid
            ? "public/results.json does not match the format this page reads, so nothing from it is shown."
            : "The held-out test run has not been published, so this page shows no figures."}
        </span>
      </GlyphLine>
      <section className="flex flex-wrap items-end gap-48 py-16">
        <div className="split-main">
          <p className="type-mono-eyebrow text-ink-faint">EXECUTION ACCURACY · HELD-OUT TEST SET</p>
          <h1 className="type-display-hero mt-12">Not measured yet.</h1>
          <p className="mt-16 max-w-measure-prose text-ink-muted">
            The missing run is the first test run of the 36 held-out questions. When it is published, this page shows how
            many it got right, with the interval, every question pass or fail, and the SQL behind each.
          </p>
        </div>
        <aside className={`split-side ${card}`}>
          <dl>
            {[
              ["last run", "none yet"],
              ["next run", <NextRun key="next" />],
              ["questions", "56, 36 held out"],
            ].map(([label, value]) => (
              <div key={String(label)} className="type-mono-figure flex justify-between gap-16 border-b border-rule py-8">
                <dt className="text-ink-faint">{label}</dt>
                <dd className="tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
          {!WEEKLY_RUNS && <p className={`mt-12 ${smallText}`}>{MANUAL_RUNS_NOTE}</p>}
        </aside>
      </section>
      <div className="flex flex-wrap gap-32">
        <Promises />
      </div>
    </>
  );
}

/** Reads the table for the visitor, from its own figures, so the words cannot drift from them. */
function Experiments({ configs, notes }: { configs: readonly Config[]; notes: readonly string[] }) {
  const tried = configs.filter((row) => row.effect !== null && row.variable !== UNCHANGED);
  const clear = tried.filter(isClear);
  const luck = configs.find((row) => row.variable === UNCHANGED);
  const flipped = luck ? luck.gained.length + luck.lost.length : 0;
  return (
    <>
      <p className="max-w-measure-prose">
        {clear.length === 0
          ? `None of the ${tried.length} changes moved the score by more than luck could explain over this few questions.`
          : `${clear.length} of the ${tried.length} changes moved the score by more than luck could easily explain. ${clear
              .map((row) => `${row.variable}, ${row.setting.charAt(0).toLowerCase()}${row.setting.slice(1)}: ${points(row.effect)} points.`)
              .join(" ")}`}{" "}
        {luck &&
          `Asking the same setup again changed ${flipped === 0 ? "no answers" : flipped === 1 ? "1 answer" : `${flipped} answers`} of ${luck.n}.`}
      </p>
      <ConfigTable configs={configs} />
      <p className={`max-w-measure-prose ${smallText}`}>
        A change counts as more than luck only when its range stays on one side of zero and an exact sign test on the
        changed answers agrees. Even so, with {tried.length} changes tried, one could pass by chance. A dash means every
        answer came out the same, so there is no range to give. Gained and lost count the answers that turned right and
        wrong. The settings were declared before any was run, all are shown, and none was used to choose how the app
        works. Fewer repairs and skipped cleaning are worked out from the published run, not asked again.
      </p>
      {notes.map((note) => (
        <p key={note} className={`max-w-measure-prose ${smallText}`}>
          {note}
        </p>
      ))}
    </>
  );
}

function Run({ results, redTeam }: { results: Results; redTeam: RedTeam | null }) {
  const { accuracy, secondary, by_cleaning: cleaning } = results;
  const published = results.split === "test" && results.complete && !results.subset;
  const interval = plusMinus(accuracy.ci);
  const asked = results.gold.filter((row) => row.condition !== "raw").length;
  const facts: [string, ReactNode][] = [
    ["last run", utcDate(new Date(results.run_at))],
    ["next run", <NextRun key="next" />],
    ["questions", String(asked)],
    ["tables", "3 public files"],
    ["model", results.model ?? "—"],
    ["prompt", results.prompt_version ?? "—"],
    ["engine", `DuckDB ${results.engine}`],
    ["commit", `${results.commit}${results.dirty ? " +" : ""}`],
  ];

  return (
    <>
      {!published && (
        <GlyphLine status="warning" className={banner}>
          <strong className="font-semibold">Not the published run.</strong>{" "}
          <span className="text-ink-muted">
            {results.split === "dev"
              ? "These are the tuning questions, not the held-out ones."
              : `${results.missing.length} questions were not run, so the figures below are partial.`}
          </span>
        </GlyphLine>
      )}
      <StaleNotice runAt={results.run_at} />

      <section className="flex flex-wrap items-end gap-48 py-16">
        <div className="reveal split-main">
          <p className="type-mono-eyebrow text-ink-faint">
            EXECUTION ACCURACY · {results.split === "test" ? "HELD-OUT TEST SET" : "TUNING SET"}
          </p>
          <h1 className="type-display-hero mt-12 tabular-nums gutter:text-[calc(var(--space-96)+var(--space-24))] gutter:leading-none">
            <span className="sr-only">Accuracy: </span>
            {percent(accuracy.point)}
            {interval && (
              <span className="text-[length:var(--space-48)] tracking-normal text-ink-muted"> {interval}</span>
            )}
          </h1>
          <p className="mt-16 max-w-measure-prose text-ink-muted">
            {accuracy.passed} of {accuracy.n} questions with a reference answer were right. An answer counts as right
            when its result holds the reference&apos;s rows, under any column names, with numbers within{" "}
            {results.scoring.relative_tolerance * 100}%. The ± is a 95% interval over {accuracy.n} questions, so it is
            wide. Treat small differences as noise.
          </p>
        </div>
        <aside style={revealAfter(140)} className={`reveal split-side ${card}`}>
          <dl>
            {facts.map(([label, value]) => (
              <div key={label} className="type-mono-figure flex justify-between gap-16 border-b border-rule py-8">
                <dt className="text-ink-faint">{label}</dt>
                <dd className="text-right tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
          <p className={`mt-12 ${smallText}`}>
            {WEEKLY_RUNS ? "Re-run every Monday. If a run is missing, this page says which one." : MANUAL_RUNS_NOTE}
          </p>
        </aside>
      </section>

      <ul className="tile-grid gap-16">
        {[
          { figure: percent(secondary.valid_sql.point, 0), label: "Wrote SQL that runs", note: of(secondary.valid_sql, "Before any repair") },
          {
            figure: percent(secondary.repair_success.point, 0),
            label: "Repairs that worked",
            note: of(secondary.repair_success, "Of queries that failed first", "Nothing needed repair"),
          },
          { figure: percent(secondary.refusal_correct.point, 0), label: "Refused when it should", note: of(secondary.refusal_correct, "On questions the data cannot answer") },
          { figure: seconds(secondary.p50_ms), label: "Typical time to answer", note: `${seconds(secondary.p95_ms)} for the slowest 5%, over ${secondary.latency_n} answers, not counting waits for the free tier` },
        ].map((item) => (
          <li key={item.label} className={card}>
            <p className="type-mono-stat tabular-nums">{item.figure}</p>
            <p className="type-label mt-4 text-ink-muted">{item.label}</p>
            <p className={`mt-4 ${faintText}`}>{item.note}</p>
          </li>
        ))}
      </ul>

      <div className="flex flex-wrap gap-32">
        <section className="split-main">
          <h2 className="type-display-title">By kind of question.</h2>
          <p className={`mt-4 mb-16 ${compactMuted}`}>
            One average would hide the weak bands. These are reported separately on purpose, each with its own test of
            right.
          </p>
          <ul className="flex flex-col gap-12">
            {results.by_type.map((item, index) => (
              <li
                key={item.type}
                className="grid grid-cols-[var(--space-96)_minmax(0,1fr)_var(--space-96)] items-center gap-12 gutter:grid-cols-[calc(var(--space-96)*1.5)_minmax(0,1fr)_var(--space-96)]"
              >
                <span className="type-body-compact">{TYPE_LABELS[item.type]}</span>
                <span aria-hidden="true" className="block rounded-sm bg-surface">
                  <span
                    style={{ ...revealAfter(index * 70), width: `${(item.point ?? 0) * 100}%` }}
                    className="grow-bar block h-12 rounded-sm bg-chart-primary"
                  />
                </span>
                <span className="type-mono-figure text-right tabular-nums">
                  {percent(item.point, 0)} ({item.passed}/{item.n})
                </span>
                <span className={`col-span-3 -mt-8 ${faintText}`}>Right when {ruleFor(item.type)}</span>
              </li>
            ))}
          </ul>
        </section>
        <Promises />
      </div>

      <section className="flex flex-col gap-16">
        <div>
          <h2 className="type-display-title">Messy data, before and after cleaning.</h2>
          <p className={`mt-4 max-w-measure-prose ${compactMuted}`}>
            These questions are asked of a labelled practice copy: real rows from the food price data, with five kinds of
            defect injected on purpose. It is synthetic damage, not data as published. Each question is asked twice, on the
            raw table and after every detected fix, and scored against the rows before the damage.
          </p>
        </div>
        {cleaning.n === 0 ? (
          <p className={compactMuted}>This run asked no cleaning questions.</p>
        ) : (
          <ul className="tile-grid gap-16">
            {[
              { figure: ratio(cleaning.raw), label: "Right on the raw table", note: "Defects left in place" },
              { figure: ratio(cleaning.cleaned), label: "Right after cleaning", note: "Every detected fix applied" },
              {
                figure: points(cleaning.effect.point),
                label: "Points gained by cleaning",
                note: cleaning.effect.ci
                  ? `Range ${points(cleaning.effect.ci[0])} to ${points(cleaning.effect.ci[1])}, over ${cleaning.n} questions`
                  : `Over ${cleaning.n} questions`,
              },
            ].map((item) => (
              <li key={item.label} className={card}>
                <p className="type-mono-stat tabular-nums">{item.figure}</p>
                <p className="type-label mt-4 text-ink-muted">{item.label}</p>
                <p className={`mt-4 ${faintText}`}>{item.note}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-16">
        <div>
          <h2 className="type-display-title">What we tried, and what it changed.</h2>
          <p className={`mt-4 max-w-measure-prose ${compactMuted}`}>
            The same questions with a reference answer each time, one thing changed. The range is the 95% interval on the
            difference from the starting point, question by question.
          </p>
        </div>
        {results.configs.length > 0 ? (
          <Experiments configs={results.configs} notes={results.config_notes} />
        ) : (
          <p className={`max-w-measure-prose ${compactMuted}`}>
            No experiments have run yet. This run is the starting point: {results.scoring.semantics}, up to two repairs,{" "}
            {results.scoring.join} for two tables, and {results.scoring.cleaning}.
          </p>
        )}
      </section>

      <Attacks redTeam={redTeam} />

      <QuestionList rows={results.gold} />
    </>
  );
}

export default async function Page() {
  const [loaded, redTeam] = await Promise.all([getResults(), getRedTeam()]);

  return (
    <div className="flex flex-1 flex-col">
      <SiteHeader current="accuracy" />

      <main id="main" tabIndex={-1} className={`${siteContainer} flex flex-col gap-48 py-24 outline-none`}>
        {loaded.status === "ok" ? <Run results={loaded.results} redTeam={redTeam} /> : <NoRun invalid={loaded.status === "invalid"} />}
      </main>

      <footer className="border-t border-rule">
        <div className={`${siteContainer} flex flex-wrap items-center justify-between gap-24 py-32`}>
          <p className={`max-w-measure-prose ${compactMuted}`}>
            Prompts are tuned on a separate set of 20 questions. The 36 reported here are held back, and their split was
            recorded before the first run.
          </p>
          <ButtonLink href="/analyst" size="lg">
            Open the workspace
          </ButtonLink>
        </div>
      </footer>
    </div>
  );
}
