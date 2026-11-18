import type { ComponentProps, ReactNode } from "react";
import { statusGlyph, type StatusKind } from "@/lib/status";

type ChipProps = Omit<ComponentProps<"button">, "className" | "type"> & {
  /** Set this only when the chip toggles. A chip that simply acts leaves it undefined. */
  selected?: boolean;
};

export function Chip({ selected, children, ...rest }: ChipProps) {
  const look = selected
    ? "border-accent bg-accent font-medium text-on-accent"
    : "border-rule font-normal text-ink hover:border-rule-strong hover:bg-accent-wash";

  return (
    <button
      {...rest}
      type="button"
      aria-pressed={selected}
      className={`type-button inline-flex cursor-pointer items-center rounded-pill border px-16 py-8 transition-colors duration-(--motion-fast) ease-out pointer-coarse:min-h-target-min ${look}`}
    >
      {children}
    </button>
  );
}

const glyphColor: Record<StatusKind, string> = {
  good: "text-good",
  warning: "text-warning",
  serious: "text-serious",
  critical: "text-critical",
};

export function StatusPill({ status, children }: { status: StatusKind; children: ReactNode }) {
  return (
    <span className="type-label inline-flex items-center gap-4 rounded-pill border border-rule px-12 py-4 font-normal text-ink-muted">
      <span aria-hidden="true" className={glyphColor[status]}>
        {statusGlyph[status]}
      </span>
      {children}
    </span>
  );
}
