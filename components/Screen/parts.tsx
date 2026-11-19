import type { CSSProperties, ReactNode } from "react";
import { ButtonLink } from "@/components/ui/Button";
import { statusGlyph, type StatusKind } from "@/lib/status";

export const screenStack = "flex flex-col gap-32";
export const slotBox = "rounded-lg border border-dashed border-rule-strong bg-surface-inset";
export const cardBox = "rounded-lg border border-rule bg-surface shadow-raised";
export const strongText = "type-body-compact font-semibold";
export const smallText = "type-label font-normal text-ink-muted";
export const faintText = "type-label font-normal text-ink-faint";
export const compactMuted = "type-body-compact text-ink-muted";

export const revealAfter = (ms: number) => ({ "--reveal-delay": `${ms}ms` }) as CSSProperties;

/** The ledger's margin column: a short label beside each block of a page. */
export function Rail({ label, children }: { label?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-8 gutter:flex-row gutter:gap-16">
      <div
        className={`type-mono-figure w-gutter-width shrink-0 text-ink-faint ${label ? "" : "hidden gutter:block"}`}
      >
        {label}
      </div>
      <div className="min-w-0 flex-1">{children}</div>
    </section>
  );
}

export function SectionHead({
  title,
  aside,
  level = 2,
}: {
  title: string;
  aside?: ReactNode;
  level?: 1 | 2 | 3;
}) {
  const Heading = `h${level}` as "h1" | "h2" | "h3";
  return (
    <div className="mb-16 flex flex-wrap items-baseline justify-between gap-16">
      <Heading className={level === 3 ? "type-label" : "type-display-title"}>{title}</Heading>
      {aside}
    </div>
  );
}

export function NoDataBanner({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Rail>
      <div className={`reveal flex flex-wrap items-center justify-between gap-16 p-24 ${cardBox}`}>
        <div className="flex min-w-0 flex-col gap-4">
          <h1 className="type-display-title">{title}</h1>
          <p className={`max-w-measure-prose ${compactMuted}`}>{children}</p>
        </div>
        <ButtonLink href="/dataset" size="lg">
          Go to Dataset
        </ButtonLink>
      </div>
    </Rail>
  );
}

const glyphColor: Record<StatusKind, string> = {
  good: "text-good",
  warning: "text-warning",
  serious: "text-serious",
  critical: "text-critical",
};

export function GlyphLine({
  status,
  glyph,
  children,
  className = smallText,
}: {
  status: StatusKind;
  glyph?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`flex items-baseline gap-8 ${className}`}>
      <span aria-hidden="true" className={`shrink-0 ${glyphColor[status]}`}>
        {glyph ?? statusGlyph[status]}
      </span>
      <span>{children}</span>
    </div>
  );
}

export function EmptyRows({ count }: { count: number }) {
  return (
    <div aria-hidden="true" className="flex flex-col gap-8">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="h-32 rounded-md border border-dashed border-rule" />
      ))}
    </div>
  );
}
