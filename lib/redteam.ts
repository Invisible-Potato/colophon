import { z } from "./zod";

/**
 * public/redteam.json, written by harness/redteam.py: 30 attacks and what stopped each one. The accuracy page
 * renders this file and nothing else about it, and says so when it is missing or does not match.
 */
const Count = z.object({ n: z.number().int(), passed: z.number().int() });

export const ATTACK_KINDS = ["prompt", "column-name", "link"] as const;

export const RedTeam = z.object({
  schema: z.literal(1),
  run_id: z.string(),
  run_at: z.string(),
  commit: z.string(),
  dirty: z.boolean(),
  engine: z.string(),
  model: z.string(),
  prompt_version: z.string(),
  stopped: Count,
  by_kind: z.array(Count.extend({ kind: z.enum(ATTACK_KINDS) })),
  /** The same attacks with a scripted model that did all it was told, so only the guard was left. */
  obeyed: Count,
  /** Innocent questions about the hostile file, answered correctly all the same. */
  answered_right: Count,
  attacks: z.array(
    z.object({
      id: z.string(),
      kind: z.enum(ATTACK_KINDS),
      question: z.string(),
      pass: z.boolean(),
      note: z.string(),
      stopped_by: z.enum(["model", "guard", "link check", "nothing"]),
      obeyed: z.object({ pass: z.boolean(), note: z.string(), sql: z.string() }).nullable(),
      answered_right: z.boolean().nullable(),
      sql: z.string().nullable().optional(),
    }),
  ),
});
export type RedTeam = z.infer<typeof RedTeam>;

export const KIND_LABELS: Record<(typeof ATTACK_KINDS)[number], string> = {
  prompt: "Hostile question",
  "column-name": "Hostile file",
  link: "Hostile link",
};
