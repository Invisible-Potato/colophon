import type { Check } from "./types";

export type StatusKind = Check["kind"];

// CLAUDE.md rule 9: status is a glyph plus a word, never colour alone.
export const statusGlyph: Record<StatusKind, string> = {
  good: "✓",
  warning: "⚠",
  serious: "↻",
  critical: "✕",
};
