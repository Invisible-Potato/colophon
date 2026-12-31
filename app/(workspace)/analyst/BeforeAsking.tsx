import { useEffect, useState } from "react";
import { ResultRows } from "@/components/Screen/ResultRows";
import { cardBox, compactMuted, Rail, smallText, strongText } from "@/components/Screen/parts";
import type { GuardedResult } from "@/lib/duck/client";
import { payloadType } from "@/lib/agent/payload";
import { runSql, type LoadedFile } from "@/lib/duck/session";
import { formatCount } from "@/lib/format";
import { previewSql } from "@/lib/queries";

const PREVIEW_ROWS = 14;

const receipts = [
  { name: "Answer", text: "Written in this tab from the result" },
  { name: "SQL", text: "The query that produced it" },
  { name: "Rows", text: "What is behind each figure" },
  { name: "Sent", text: "The exact request, byte for byte" },
  { name: "Checks", text: "What was tested, and what looked wrong" },
] as const;

/** Fills the page until the first question: the rows, beside the only things a request will hold. */
export function BeforeAsking({ file }: { file: LoadedFile }) {
  const [preview, setPreview] = useState<{ of: LoadedFile["columns"]; outcome: GuardedResult } | null>(null);
  const { tableName, columns } = file;
  useEffect(() => {
    let cancelled = false;
    void runSql(previewSql(tableName, PREVIEW_ROWS)).then(({ outcome }) => {
      if (!cancelled) setPreview({ of: columns, outcome });
    });
    return () => {
      cancelled = true;
    };
  }, [tableName, columns]);
  const outcome = preview?.of === columns ? preview.outcome : null;
  const confirmed = Object.values(file.meanings.columns).filter(({ state }) => state === "confirmed").length;
  const second = file.second?.status === "ready" && file.second.key ? file.second : null;

  return (
    <Rail label="DATA">
      <div className="flex flex-col gap-24">
        <div className="flex flex-wrap items-stretch gap-24">
          <section aria-labelledby="preview-heading" className={`split-main flex flex-col gap-12 p-24 ${cardBox}`}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-16 gap-y-4">
              <h2 id="preview-heading" className={strongText}>
                Read in this tab: the rows
              </h2>
              <p className={smallText}>
                The first {PREVIEW_ROWS}
                {file.rows === null ? "" : ` of ${formatCount(file.rows)}`}. None of them is sent
              </p>
            </div>
            {outcome?.status === "ok" ? (
              <ResultRows result={outcome.result} label="First rows of the table" />
            ) : (
              <p role="status" className={compactMuted}>
                {outcome ? "The rows could not be shown here. You can still ask." : "Reading the first rows…"}
              </p>
            )}
          </section>

          <section aria-labelledby="sent-heading" className={`split-side p-24 ${cardBox}`}>
            <h2 id="sent-heading" className={strongText}>
              Sent when you ask: the names
            </h2>
            <p className={`mt-4 mb-12 ${smallText}`}>
              Your question, the table&apos;s name, {formatCount(columns.length)} column names and their types
              {confirmed > 0 && `, and ${formatCount(confirmed)} ${confirmed === 1 ? "meaning" : "meanings"} you confirmed`}
              {second && `. Also the names in ${second.tableName} and the columns that join them`}.
            </p>
            <ul className="flex flex-col">
              {columns.map(({ name, type }) => (
                <li key={name} className="type-mono-figure flex justify-between gap-8 py-4">
                  <span className="min-w-0 break-words text-ink-muted">{name}</span>
                  <span className="shrink-0 text-ink-faint">{payloadType(type)}</span>
                </li>
              ))}
            </ul>
            <p className={`mt-12 ${smallText}`}>
              A query that fails is sent back with its error. Every request is printed with the answer.
            </p>
          </section>
        </div>

        <section aria-labelledby="receipts-heading">
          <h2 id="receipts-heading" className="type-label mb-12">
            What comes with every answer
          </h2>
          <dl className={`cell-grid [--cell-min:calc(var(--space-32)*5)] ${cardBox}`}>
            {receipts.map(({ name, text }) => (
              <div key={name} className="p-16">
                <dt className="type-mono-figure text-ink">{name}</dt>
                <dd className={`mt-4 ${smallText}`}>{text}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
    </Rail>
  );
}
