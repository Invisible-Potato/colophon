"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { AnswerChart } from "@/components/AnswerCard/Chart";
import { compactMuted, GlyphLine, Rail, slotBox, smallText, strongText } from "@/components/Screen/parts";
import { useDataSession } from "@/components/Screen/SampleState";
import { Button, ButtonLink } from "@/components/ui/Button";
import { formatFigure } from "@/lib/agent/result-shape";
import { CHART_HEIGHT, buildChartSpec } from "@/lib/chart";
import { dashboardPlan, type DashboardPlan, type Kpi } from "@/lib/dashboard";
import type { GuardedResult } from "@/lib/duck/client";
import { runSql, type LoadedFile } from "@/lib/duck/session";
import { formatCount } from "@/lib/format";
import { setDraft } from "@/lib/handoff";
import { loadPins, removePin, type Pin } from "@/lib/pins";

const tile = "card-lift rounded-lg border border-rule bg-surface p-24 shadow-raised";

const failure = (outcome: GuardedResult) =>
  outcome.status === "refused" ? outcome.reason : outcome.status === "failed" ? outcome.error : `The query ${outcome.status === "timed-out" ? "took too long" : "returned too many rows"}.`;

function kpiFigure(kpi: Kpi, outcome: GuardedResult | undefined) {
  if (!outcome) return "…";
  if (outcome.status !== "ok") return "not available";
  const row = outcome.result.rows[0] ?? [];
  if (kpi.shape === "range") {
    if (row[0] === null || row[0] === undefined) return "no dates";
    // Safari would end a line at a hyphen inside a date.
    return (
      <>
        <span className="whitespace-nowrap">{String(row[0])}</span> to <span className="whitespace-nowrap">{String(row[1])}</span>
      </>
    );
  }
  return formatFigure(row[0] ?? null);
}

type Computed = { plan: DashboardPlan; outcomes: Map<string, GuardedResult> };
type PinRun = { pin: Pin; outcome: GuardedResult };

function Board({ file }: { file: LoadedFile }) {
  const router = useRouter();
  const plan = useMemo(() => dashboardPlan(file.tableName, file.columns), [file.tableName, file.columns]);
  const [computed, setComputed] = useState<Computed | null>(null);
  const [pins, setPins] = useState<{ hash: string; runs: PinRun[] } | null>(null);
  const [refresh, setRefresh] = useState(0);
  const outcomes = computed?.plan === plan ? computed.outcomes : new Map<string, GuardedResult>();
  const fixes = file.cleaning.fixes.filter((fix) => fix.state === "applied").length;

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const results = new Map<string, GuardedResult>();
      for (const item of [...plan.kpis, ...plan.charts]) {
        results.set(item.id, (await runSql(item.sql)).outcome);
        if (cancelled) return;
      }
      setComputed({ plan, outcomes: results });
    })();
    return () => {
      cancelled = true;
    };
  }, [plan]);

  // Each pin re-runs on the loaded data, through the guard, every time this page opens.
  const hash = file.datasetHash;
  useEffect(() => {
    if (!hash) return;
    let cancelled = false;
    void (async () => {
      const runs: PinRun[] = [];
      for (const pin of await loadPins(hash)) {
        runs.push({ pin, outcome: (await runSql(pin.sql)).outcome });
        if (cancelled) return;
      }
      setPins({ hash, runs });
    })();
    return () => {
      cancelled = true;
    };
  }, [hash, refresh, file.columns]);

  const openInSqlLab = (sql: string, run: boolean) => {
    setDraft({ target: "sql", text: sql, run });
    router.push("/sql");
  };

  const pinRuns = pins && pins.hash === hash ? pins.runs : null;

  return (
    <div className="flex flex-col gap-48">
      <Rail>
        <div>
          <h1 className="type-display-title break-words">{file.fileName}</h1>
          <p className={`mt-4 ${compactMuted}`}>
            {file.rows === null ? "" : `${formatCount(file.rows)} rows · `}chosen from the column types · computed in this tab
          </p>
        </div>
      </Rail>

      <Rail label="KEY">
        <ul className="tile-grid gap-16">
          {plan.kpis.map((kpi) => {
            const outcome = outcomes.get(kpi.id);
            return (
              <li key={kpi.id} className={tile}>
                <p className="type-label text-ink-muted">{kpi.label}</p>
                {/* A range is two figures, so it is set smaller to stay on one or two lines. */}
                <p className={`mt-8 break-words tabular-nums ${kpi.shape === "range" ? "type-mono-figure text-ink" : "type-mono-stat"}`}>
                  {kpiFigure(kpi, outcome)}
                </p>
                {outcome && outcome.status !== "ok" && (
                  <p className={`mt-4 ${smallText}`}>{failure(outcome)}</p>
                )}
                {/* Pulled out by its own padding, so the words line up with the figure. */}
                <div className="-ml-12">
                  <Button variant="quiet" size="sm" aria-label={`See the query for ${kpi.label}`} onClick={() => openInSqlLab(kpi.sql, false)}>
                    See the query
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      </Rail>

      <Rail label="AUTO">
        <div className="mb-16 flex flex-wrap items-baseline justify-between gap-16">
          <h2 className="type-label">Built from your data</h2>
          <p className={smallText}>Chosen from the column types. Nothing is sent to choose or draw them</p>
        </div>
        {plan.charts.length === 0 ? (
          <p className={compactMuted}>This table has no date or category column to chart. The figures above still apply.</p>
        ) : (
          <div className="flex flex-wrap gap-16">
            {plan.charts.map((chart) => {
              const outcome = outcomes.get(chart.id);
              const spec = outcome?.status === "ok" ? buildChartSpec(chart.suggestion, outcome.result, chart.title) : null;
              return (
                <div key={chart.id} className={`flex min-w-0 flex-[1_1_var(--sidebar-width)] flex-col gap-12 ${tile}`}>
                  {spec ? (
                    <AnswerChart spec={spec} title={chart.title} />
                  ) : (
                    <div>
                      <p className={strongText}>{chart.title}</p>
                      <p className={`mt-4 ${smallText}`} style={outcome ? undefined : { minHeight: CHART_HEIGHT }}>
                        {!outcome ? "Computing…" : outcome.status !== "ok" ? failure(outcome) : "Too few values to chart."}
                      </p>
                    </div>
                  )}
                  <div className="mt-auto -ml-12 flex flex-wrap gap-8">
                    <Button variant="quiet" size="sm" aria-label={`See the query for ${chart.title}`} onClick={() => openInSqlLab(chart.sql, false)}>
                      See the query
                    </Button>
                    <Button variant="quiet" size="sm" aria-label={`See the rows for ${chart.title}`} onClick={() => openInSqlLab(chart.sql, true)}>
                      See the rows
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Rail>

      <Rail label="PINNED">
        <div className="mb-16 flex flex-wrap items-baseline justify-between gap-16">
          <h2 className="type-label">Pinned from the Analyst and Pivot Tables</h2>
          <p className={smallText}>Each one re-runs on the loaded data when you open this page</p>
        </div>
        {!hash ? (
          <p className={compactMuted}>Pins are kept per file, and this file could not be identified, so none can be kept.</p>
        ) : !pinRuns ? (
          <p role="status" className={compactMuted}>
            Running pins…
          </p>
        ) : pinRuns.length === 0 ? (
          <div className={`flex flex-wrap items-center justify-between gap-16 p-24 ${slotBox}`}>
            <p className={compactMuted}>Nothing pinned. Pin a chart from an Analyst answer or a pivot.</p>
            <div className="flex flex-wrap gap-8">
              <ButtonLink href="/analyst" variant="secondary">
                Ask a question
              </ButtonLink>
              <ButtonLink href="/pivot" variant="secondary">
                Build a pivot
              </ButtonLink>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap gap-16">
            {pinRuns.map(({ pin, outcome }) => {
              const spec = outcome.status === "ok" ? buildChartSpec(pin.chart, outcome.result, pin.question) : null;
              return (
                <figure key={pin.id} aria-label={pin.question} className={`flex min-w-0 flex-[1_1_var(--sidebar-width)] flex-col gap-12 ${tile}`}>
                  <figcaption>
                    <p className={smallText}>{pin.source === "pivot" ? "From a pivot" : "You asked"}</p>
                    <p className="type-display-answer break-words">{pin.question}</p>
                  </figcaption>
                  {spec ? (
                    <AnswerChart spec={spec} title={`${pin.chart.y} by ${pin.chart.x}`} />
                  ) : (
                    <GlyphLine status="critical" className={compactMuted}>
                      {outcome.status === "ok"
                        ? "The result no longer fits this chart."
                        : `This pin no longer runs on the loaded data: ${failure(outcome)}`}
                    </GlyphLine>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-12 border-t border-rule pt-12">
                    <span className="type-mono-figure text-ink-faint">
                      pinned {pin.at.slice(0, 10)}
                      {outcome.status === "ok" && ` · ${formatCount(outcome.result.rows.length)} rows`}
                    </span>
                    <span className="flex items-center gap-8">
                      <Button variant="quiet" size="sm" aria-label={`Open ${pin.question} in SQL Lab`} onClick={() => openInSqlLab(pin.sql, true)}>
                        Open in SQL Lab
                      </Button>
                      <Button
                        variant="quiet"
                        size="sm"
                        aria-label={`Unpin ${pin.question}`}
                        onClick={() => void removePin(hash, pin.id).then(() => setRefresh((count) => count + 1))}
                      >
                        Unpin
                      </Button>
                    </span>
                  </div>
                </figure>
              );
            })}
          </div>
        )}
      </Rail>

      <div className="border-t border-rule pt-24">
        <Rail>
          <div className="flex flex-wrap items-center justify-between gap-16">
            <GlyphLine status={fixes > 0 ? "good" : "warning"}>
              {fixes > 0
                ? `Everything here was computed after ${fixes} ${fixes === 1 ? "fix" : "fixes"} to the data.`
                : "Everything here was computed on the values as loaded, with no fixes applied."}{" "}
              <Link href="/dataset" className="underline">
                {fixes > 0 ? "See them" : "See the dataset"}
              </Link>
            </GlyphLine>
          </div>
        </Rail>
      </div>
    </div>
  );
}

export function Real() {
  const session = useDataSession();
  return session.status === "ready" ? <Board file={session.file} /> : null;
}
