import type { Metadata } from "next";
import { SiteHeader, siteContainer } from "@/components/Landing/SiteHeader";
import { compactMuted, faintText, GlyphLine, revealAfter, smallText } from "@/components/Screen/parts";
import { ButtonLink } from "@/components/ui/Button";
import {
  sampleByType,
  sampleHeadline,
  samplePromises,
  sampleRunFacts,
  sampleSecondary,
} from "@/lib/accuracy-sample";
import { ConfigTable } from "./ConfigTable";
import { QuestionList } from "./QuestionList";

export const metadata: Metadata = { title: "How often is this right?" };

const card = "rounded-card border border-rule bg-surface p-24 shadow-card";

export default function Page() {
  return (
    <div className="flex flex-1 flex-col">
      <SiteHeader current="accuracy" />

      <main className={`${siteContainer} flex flex-col gap-48 py-24`}>
        <GlyphLine
          status="warning"
          className="type-body-compact rounded-md border border-rule-strong bg-surface px-16 py-12"
        >
          <strong className="font-semibold">Sample figures.</strong>{" "}
          <span className="text-ink-muted">
            The first scheduled run has not happened yet. Nothing below is a measured result.
          </span>
        </GlyphLine>

        <section className="flex flex-wrap items-end gap-48 py-16">
          <div className="reveal split-main">
            <p className="type-mono-eyebrow text-ink-faint">EXECUTION ACCURACY · HELD-OUT TEST SET</p>
            <h1 className="type-display-hero mt-12 tabular-nums gutter:text-[calc(var(--space-96)+var(--space-24))] gutter:leading-none">
              <span className="sr-only">Sample accuracy: </span>
              {sampleHeadline.accuracy}
              <span className="text-[length:var(--space-48)] tracking-normal text-ink-muted">
                {" "}
                {sampleHeadline.interval}
              </span>
            </h1>
            <p className="mt-16 max-w-measure-prose text-ink-muted">
              An answer counts as right when its result matches the reference result exactly. The ± is
              a 95% interval over 51 questions, so it is wide. Treat small differences as noise.
            </p>
          </div>
          <aside style={revealAfter(140)} className={`reveal split-side ${card}`}>
            <dl>
              {sampleRunFacts.map((fact) => (
                <div
                  key={fact.label}
                  className="type-mono-figure flex justify-between gap-16 border-b border-rule py-8"
                >
                  <dt className="text-ink-faint">{fact.label}</dt>
                  <dd className="tabular-nums">{fact.value}</dd>
                </div>
              ))}
            </dl>
            <p className={`mt-12 ${smallText}`}>
              Re-run every Monday. If a run is missing, this page says which one.
            </p>
          </aside>
        </section>

        <ul className="tile-grid gap-16">
          {sampleSecondary.map((item) => (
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
              One average would hide the weak bands. These are reported separately on purpose.
            </p>
            <ul className="flex flex-col gap-12">
              {sampleByType.map((item, index) => (
                <li
                  key={item.label}
                  className="grid grid-cols-[var(--space-96)_minmax(0,1fr)_var(--space-96)] items-center gap-12 gutter:grid-cols-[calc(var(--space-96)*1.5)_minmax(0,1fr)_var(--space-96)]"
                >
                  <span className="type-body-compact">{item.label}</span>
                  <span aria-hidden="true" className="block rounded-sm bg-surface">
                    <span
                      style={{ ...revealAfter(index * 70), width: `${item.percent}%` }}
                      className="grow-bar block h-12 rounded-sm bg-chart-primary"
                    />
                  </span>
                  <span className="type-mono-figure text-right tabular-nums">
                    {item.percent}% ({item.count})
                  </span>
                </li>
              ))}
            </ul>
          </section>

          <section className={`flex-[1_1_var(--sidebar-width)] ${card}`}>
            <h2 className="type-label mb-12">Promises checked on every change</h2>
            <ul>
              {samplePromises.map((promise) => (
                <li key={promise} className="border-b border-rule py-8">
                  <GlyphLine status="good" className="type-body-compact">
                    <span className="font-medium text-ink-muted">Passing</span> {promise}
                  </GlyphLine>
                </li>
              ))}
            </ul>
          </section>
        </div>

        <section className="flex flex-col gap-16">
          <div>
            <h2 className="type-display-title">What we tried, and what it changed.</h2>
            <p className={`mt-4 ${compactMuted}`}>
              Same questions each time, one thing changed. The range is the 95% interval on the
              difference.
            </p>
          </div>
          <ConfigTable />
        </section>

        <QuestionList />
      </main>

      <footer className="border-t border-rule">
        <div className={`${siteContainer} flex flex-wrap items-center justify-between gap-24 py-32`}>
          <p className={`max-w-measure-prose ${compactMuted}`}>
            Prompts were tuned on a separate set of questions. The ones on this page were held back and
            run once per configuration.
          </p>
          <ButtonLink href="/analyst" size="lg">
            Open the workspace
          </ButtonLink>
        </div>
      </footer>
    </div>
  );
}
