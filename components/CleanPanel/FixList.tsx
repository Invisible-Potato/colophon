"use client";

import { useId } from "react";
import { GlyphLine, SectionHead } from "@/components/Screen/parts";
import { Button } from "@/components/ui/Button";
import type { FixCopy } from "@/lib/clean/detect";
import type { Fix } from "@/lib/types";

export type ListedFix = Pick<Fix, "id" | "column" | "evidence" | "state"> & FixCopy;

const panel = "overflow-hidden rounded-card border border-rule bg-surface shadow-card";
const rowLine = "flex flex-wrap items-center gap-x-16 gap-y-8 border-b border-rule px-24 py-12 last:border-b-0";

function FixRow({ fix, onSet }: { fix: ListedFix; onSet: (id: string, state: Fix["state"]) => void }) {
  const labelId = useId();
  return (
    <li className={rowLine}>
      <span id={labelId} className="type-mono-figure w-96 shrink-0 break-words">
        {fix.column === "*" ? "all rows" : fix.column}
      </span>
      <div className="min-w-0 flex-[1_1_var(--sidebar-width)]">
        <p className="type-body-compact">{fix.problem}</p>
        <p className="type-mono-figure break-words text-ink-muted">{fix.evidence}</p>
      </div>
      <div className="flex flex-wrap items-center gap-8">
        {fix.state === "undone" ? (
          <>
            <Button variant="primary" size="sm" aria-describedby={labelId} onClick={() => onSet(fix.id, "applied")}>
              {fix.actionLabel}
            </Button>
            <Button size="sm" aria-describedby={labelId} onClick={() => onSet(fix.id, "left")}>
              Leave as is
            </Button>
          </>
        ) : (
          <>
            <GlyphLine status={fix.state === "applied" ? "good" : "warning"}>
              {fix.state === "applied" ? fix.fixedLabel : "Left as is"}
            </GlyphLine>
            <Button size="sm" aria-describedby={labelId} onClick={() => onSet(fix.id, "undone")}>
              Undo
            </Button>
          </>
        )}
      </div>
    </li>
  );
}

export function FixList({
  fixes,
  level,
  onSet,
  onUndoAll,
}: {
  fixes: readonly ListedFix[];
  level: 1 | 2;
  onSet: (id: string, state: Fix["state"]) => void;
  onUndoAll: () => void;
}) {
  const fixed = fixes.filter((fix) => fix.state === "applied").length;
  return (
    <>
      <SectionHead
        level={level}
        title="Fix what would make answers wrong."
        aside={
          fixes.length > 0 ? (
            <div className="flex items-baseline gap-16">
              <span className="type-mono-figure text-ink-muted">
                {fixed} of {fixes.length} fixed
              </span>
              <Button size="sm" onClick={onUndoAll}>
                Undo all
              </Button>
            </div>
          ) : undefined
        }
      />
      {fixes.length > 0 && (
        <ul className={panel}>
          {fixes.map((fix) => (
            <FixRow key={fix.id} fix={fix} onSet={onSet} />
          ))}
        </ul>
      )}
    </>
  );
}
