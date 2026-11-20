"use client";

import Link from "next/link";
import { useState } from "react";
import { FilePicker } from "@/components/Screen/FileLoading";
import { compactMuted, GlyphLine, Rail, SectionHead, smallText } from "@/components/Screen/parts";
import { Button } from "@/components/ui/Button";
import { chooseJoinKey, loadSecondFile, removeSecondFile, type LoadedFile } from "@/lib/duck/session";
import { formatCount } from "@/lib/format";

const panel = "overflow-hidden rounded-card border border-rule bg-surface shadow-card";

function TableCell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-4 border-b border-rule p-24 gutter:border-r gutter:border-b-0">
      <p className="type-mono-eyebrow text-ink-faint">{title}</p>
      {children}
    </div>
  );
}

export function JoinStrip({ file }: { file: LoadedFile }) {
  const second = file.second;
  const [index, setIndex] = useState(0);
  const proposals = second?.proposals ?? [];
  const proposal = proposals[Math.min(index, Math.max(0, proposals.length - 1))];
  const key = second?.key;
  const confirmedHere =
    key && proposal && key.left_column === proposal.leftColumn && key.right_column === proposal.rightColumn;

  return (
    <Rail label="JOIN">
      <SectionHead
        level={3}
        title="Relate a second dataset"
        aside={<span className={smallText}>Optional. One question can then draw on both</span>}
      />
      <div className={`${panel} grid gutter:grid-cols-3`}>
        <TableCell title="TABLE A · LOADED">
          <p className="type-mono-figure mt-4 break-words">{file.fileName}</p>
          <p className="type-mono-figure text-ink-muted">
            {file.rows === null ? "rows unknown" : `${formatCount(file.rows)} rows`} · {file.columns.length} cols
          </p>
        </TableCell>
        <TableCell title={second?.status === "ready" ? "TABLE B · LOADED" : "TABLE B"}>
          {!second && (
            <div className="mt-4 flex flex-col items-start gap-8">
              <p className={smallText}>Read in this tab, like the first.</p>
              <FilePicker variant="secondary" size="sm" label="Choose a second data file" onFile={(chosen) => void loadSecondFile(chosen)}>
                Choose a second file
              </FilePicker>
            </div>
          )}
          {second?.status === "loading" && (
            <p role="status" className={`mt-4 ${compactMuted}`}>
              Loading {second.fileName} and comparing its values…
            </p>
          )}
          {second?.status === "error" && (
            <div className="mt-4 flex flex-col items-start gap-8">
              <GlyphLine status="critical" className={compactMuted}>
                {second.fileName}: {second.error}
              </GlyphLine>
              <Button size="sm" onClick={() => void removeSecondFile()}>
                Clear
              </Button>
            </div>
          )}
          {second?.status === "ready" && (
            <>
              <p className="type-mono-figure mt-4 break-words">{second.fileName}</p>
              <p className="type-mono-figure text-ink-muted">
                {second.rows === null ? "rows unknown" : `${formatCount(second.rows)} rows`} · {second.columns.length} cols ·
                query it as {second.tableName}
              </p>
              <div className="mt-4">
                <Button variant="quiet" size="sm" onClick={() => void removeSecondFile()}>
                  Remove this file
                </Button>
              </div>
            </>
          )}
        </TableCell>
        <div className="flex flex-col gap-4 p-24">
          <p className="type-mono-eyebrow text-ink-faint">{key ? "KEY" : "PROPOSED KEY"}</p>
          {second?.status === "ready" && proposal ? (
            <>
              <p className="type-mono-figure mt-4 break-all">
                a.{proposal.leftColumn} <span className="text-accent">=</span> b.{proposal.rightColumn}
              </p>
              <div className="mt-4 flex flex-wrap items-start gap-8">
                {confirmedHere ? (
                  <>
                    <GlyphLine status="good">Key confirmed</GlyphLine>
                    <Button size="sm" onClick={() => void chooseJoinKey(null)}>
                      Undo
                    </Button>
                  </>
                ) : (
                  <Button variant="primary" size="sm" aria-disabled={second.busy} onClick={() => !second.busy && void chooseJoinKey(proposal)}>
                    Confirm key
                  </Button>
                )}
                {proposals.length > 1 && (
                  <Button size="sm" onClick={() => setIndex((at) => (at + 1) % proposals.length)}>
                    Choose another
                  </Button>
                )}
              </div>
            </>
          ) : (
            <p className={`mt-4 ${smallText}`}>
              {second?.status === "ready"
                ? "No pair of columns shares values, so these two tables cannot be joined as they are."
                : "Load a second file to see which columns it shares with the first."}
            </p>
          )}
        </div>
      </div>
      {second?.status === "ready" && proposal && (
        <div className="mt-12 flex flex-col gap-8">
          <GlyphLine status="good" className="type-body-compact">
            <span className="font-medium text-ink-muted">Matched</span> {formatCount(proposal.matched)} of{" "}
            {formatCount(proposal.rightDistinct)} {proposal.rightColumn} values match a {proposal.leftColumn} exactly
          </GlyphLine>
          {proposal.matched < proposal.rightDistinct && (
            <GlyphLine status="warning" className="type-body-compact">
              <span className="font-medium text-ink-muted">Caveat</span>{" "}
              {formatCount(proposal.rightDistinct - proposal.matched)} do not. Any answer joining these two will say how
              many rows it dropped
            </GlyphLine>
          )}
          {confirmedHere && second.stats && (
            <GlyphLine status={second.stats.leftUnmatched + second.stats.rightUnmatched > 0 ? "warning" : "good"} className="type-body-compact">
              <span className="font-medium text-ink-muted">Rows</span> {formatCount(second.stats.leftUnmatched)} of{" "}
              {formatCount(second.stats.leftRows)} rows in {key?.left_table} and {formatCount(second.stats.rightUnmatched)} of{" "}
              {formatCount(second.stats.rightRows)} in {key?.right_table} have no match on this key
            </GlyphLine>
          )}
        </div>
      )}
      <p className={`mt-12 max-w-measure-prose ${compactMuted}`}>
        The key is proposed by comparing the two tables&apos; values in this tab, and you confirm it. Only the
        confirmed pair of column names is sent with a question. Multi-table questions are reported as their own band
        on{" "}
        <Link href="/accuracy" className="underline">
          the evaluation page
        </Link>
        .
      </p>
    </Rail>
  );
}
