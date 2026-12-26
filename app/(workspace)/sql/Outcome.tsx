import type { ReactNode } from "react";
import { GlyphLine, strongText } from "@/components/Screen/parts";

/** A query that did not run, with the real error text. */
export function Outcome({
  status,
  title,
  error,
  children,
}: {
  status: "critical" | "warning";
  title: ReactNode;
  error: string;
  children: ReactNode;
}) {
  return (
    <div
      className={`flex flex-col gap-12 rounded-lg border border-l-4 border-rule-strong bg-surface-inset p-24 ${status === "critical" ? "border-l-critical" : "border-l-warning"}`}
    >
      <GlyphLine status={status} className={strongText}>
        {title}
      </GlyphLine>
      {children}
      <pre tabIndex={0} className="type-mono-code overflow-x-auto rounded-sm bg-surface-sunk p-12 text-ink-muted">
        {error}
      </pre>
    </div>
  );
}
