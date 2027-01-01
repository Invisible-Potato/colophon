import type { Check } from "./types";

export type StatusKind = Check["kind"];

// CLAUDE.md rule 9: status is a glyph plus a word, never colour alone.
export const statusGlyph: Record<StatusKind, string> = {
  good: "✓",
  // The second character asks for the plain sign. Without it, an iPhone draws an orange emoji instead of our colour.
  warning: "⚠\uFE0E",
  serious: "↻",
  critical: "✕",
};
