"use client";

import Link from "next/link";
import { useState } from "react";
import { compactMuted, GlyphLine, Rail, SectionHead, smallText } from "@/components/Screen/parts";
import { Button } from "@/components/ui/Button";
import { setMeaning, suggestMeanings, type LoadedFile } from "@/lib/duck/session";
import { formatCount } from "@/lib/format";

const panel = "overflow-hidden rounded-card border border-rule bg-surface shadow-card";
const rowLine = "flex flex-wrap items-center gap-x-16 gap-y-8 px-24 py-12";
const codeWell =
  "type-mono-code max-w-full overflow-x-auto whitespace-pre-wrap break-words rounded-sm border border-rule bg-surface-sunk p-16 text-ink";

function MeaningRow({ column, type, file }: { column: string; type: string; file: LoadedFile }) {
  const entry = file.meanings.columns[column];
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(entry?.meaning ?? "");
  const confirmed = entry?.state === "confirmed";

  return (
    <li className={rowLine}>
      <span className="type-mono-figure w-96 shrink-0 break-words">{column}</span>
      <span className="type-mono-figure w-64 shrink-0 break-words text-ink-faint">{type}</span>
      {editing ? (
        <form
          className="flex min-w-0 flex-[1_1_var(--sidebar-width)] flex-wrap items-center gap-8"
          onSubmit={(event) => {
            event.preventDefault();
            if (!draft.trim()) return;
            void setMeaning(column, { meaning: draft.trim(), state: "confirmed" });
            setEditing(false);
          }}
        >
          <input
            aria-label={`Meaning of ${column}`}
            value={draft}
            maxLength={300}
            onChange={(event) => setDraft(event.target.value)}
            className="type-body-compact min-w-0 flex-1 rounded-sm border border-rule-strong bg-surface px-12 py-4 text-ink"
          />
          <Button type="submit" variant="primary" size="sm">
            Save
          </Button>
          <Button size="sm" onClick={() => setEditing(false)}>
            Cancel
          </Button>
        </form>
      ) : (
        <>
          <span
            className={`type-body-compact min-w-0 flex-[1_1_var(--space-96)] break-words ${confirmed ? "text-ink" : "text-ink-muted"}`}
          >
            {entry?.meaning || "No meaning yet"}
          </span>
          <div className="flex flex-wrap items-center gap-8">
            {confirmed ? (
              <GlyphLine status="good">Confirmed</GlyphLine>
            ) : (
              entry && (
                <Button
                  variant="primary"
                  size="sm"
                  aria-label={`Confirm ${column}`}
                  onClick={() => void setMeaning(column, { meaning: entry.meaning, state: "confirmed" })}
                >
                  Confirm
                </Button>
              )
            )}
            <Button
              size="sm"
              aria-label={`Edit ${column}`}
              onClick={() => {
                setDraft(entry?.meaning ?? "");
                setEditing(true);
              }}
            >
              Edit
            </Button>
          </div>
        </>
      )}
    </li>
  );
}

export function MeaningStrip({ file }: { file: LoadedFile }) {
  const { meanings } = file;
  const confirmed = file.columns.filter(({ name }) => meanings.columns[name]?.state === "confirmed").length;
  const suggested = Object.keys(meanings.columns).length > 0;

  return (
    <Rail label="MEANING">
      <SectionHead
        title="Confirm what each column means."
        aside={
          <span className="type-mono-figure text-ink-muted tabular-nums">
            {formatCount(confirmed)} of {formatCount(file.columns.length)} confirmed
          </span>
        }
      />
      <ul className={`cell-grid [--cell-min:max(calc(var(--space-96)*5),40%)] ${panel}`}>
        {file.columns.map(({ name, type }) => (
          <MeaningRow key={name} column={name} type={type} file={file} />
        ))}
      </ul>
      <div className="mt-12 flex flex-col gap-8">
        {meanings.status === "asking" ? (
          <p role="status" className={compactMuted}>
            Asking the model for suggestions… This can take a minute when the free tier is busy.
          </p>
        ) : (
          <div className="flex flex-wrap items-center gap-12">
            <Button onClick={() => void suggestMeanings()}>{suggested ? "Suggest again" : "Suggest meanings"}</Button>
            <span className={smallText}>
              Sends this table&apos;s column names and types in one request. Rows are not sent.
            </span>
          </div>
        )}
        {meanings.status === "error" && meanings.error && (
          <GlyphLine status="critical" className={compactMuted}>
            {meanings.error}
          </GlyphLine>
        )}
        {!meanings.remembered && (
          <GlyphLine status="warning" className={compactMuted}>
            This browser would not store the meanings, so they will be lost when the page closes.
          </GlyphLine>
        )}
        {meanings.sent && (
          <details>
            <summary className="type-label cursor-pointer text-ink-muted">
              See what was sent ({formatCount(meanings.sent.bytes)} bytes)
            </summary>
            <pre tabIndex={0} className={`${codeWell} mt-8`}>
              {String(meanings.sent.body)}
            </pre>
          </details>
        )}
      </div>
      <p className={`mt-12 max-w-measure-prose ${compactMuted}`}>
        Only confirmed meanings are sent with a question. Unconfirmed columns do not block asking; an answer that
        uses one carries a caveat. What confirming changes is measured on{" "}
        <Link href="/accuracy" className="underline">
          the evaluation page
        </Link>
        .
      </p>
    </Rail>
  );
}
