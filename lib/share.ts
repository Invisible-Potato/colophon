import { z } from "./zod";
import type { AgentRun } from "./agent/run";
import type { LoadedFile } from "./duck/session";
import type { Fix } from "./types";

/**
 * A share link: /analyst#share=… The part after # is never sent to a server.
 *
 * It holds what is needed to compute the answer again, and nothing the answer said: no row, no figure, no
 * chart data, no evidence for a fix. Those all hold values from the data, so they are worked out again when
 * the link is opened, from the reader's own copy of the file.
 *
 * Whoever makes a link controls every byte of it. So it is capped before and after it is inflated, checked
 * against a strict schema, and its SQL runs only through runGuarded. It names fixes but cannot describe one.
 */
export const SHARE_PREFIX = "#share=";
export const MAX_LINK_BYTES = 8 * 1024;
export const MAX_INFLATED_BYTES = 256 * 1024;

/**
 * Control and formatting characters can make text read differently from what it says, such as SQL that shows
 * in another order than it runs. Line breaks, tabs and the two joiners some scripts need are kept.
 */
const HIDDEN = /[^\P{C}\n\r\t\u200C\u200D]/u;
const text = (max: number) => z.string().min(1).max(max).refine((value) => !HIDDEN.test(value), "Hidden characters.");

const DEFECTS = ["date-format", "totals-row", "numeric-as-text", "case-variants", "trailing-space", "null-sentinel"];
const fixId = text(300).refine((id) => DEFECTS.includes(id.slice(0, id.indexOf(":"))), "Not a known fix.");
const source = z.object({ file: text(256), table: text(256), hash: z.string().regex(/^[0-9a-f]{16}$/) }).strict();

export const SharedLink = z
  .object({
    v: z.literal(1),
    question: text(500),
    plan: z.array(text(500)).max(6),
    sql: text(20_000),
    chart: z.object({ mark: z.enum(["bar", "line", "point"]), x: text(256), y: text(256) }).strict().nullable(),
    /** The files the SQL reads, the first table's first. */
    data: z.array(source).min(1).max(2),
    /** Whether the first file is this site's public dataset, which can be opened without the reader's help. */
    bundled: z.boolean(),
    /** Fixes in force on the first table, by name only: defect and column. */
    fixes: z.array(fixId).max(500),
    resultHash: z.string().regex(/^[0-9a-f]{64}$/),
    at: z.iso.datetime(),
  })
  .strict();
export type SharedLink = z.infer<typeof SharedLink>;

function toBase64Url(bytes: Uint8Array) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

function fromBase64Url(encoded: string) {
  if (!/^[A-Za-z0-9_-]+$/.test(encoded)) return null;
  try {
    return Uint8Array.from(atob(encoded.replaceAll("-", "+").replaceAll("_", "/")), (char) => char.charCodeAt(0));
  } catch {
    return null;
  }
}

/** Reads a stream and gives up the moment it passes the limit, so a small link cannot unpack into a huge one. */
async function readCapped(stream: ReadableStream<Uint8Array>, limit: number) {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    all.set(chunk, at);
    at += chunk.byteLength;
  }
  return all;
}

const through = (bytes: Uint8Array, transform: CompressionStream | DecompressionStream) =>
  new Blob([bytes as BlobPart]).stream().pipeThrough(transform as ReadableWritablePair<Uint8Array, Uint8Array>);

/** The fragment for a link, or null when it would be longer than a link may be. */
export async function encodeLink(link: SharedLink): Promise<string | null> {
  const json = new TextEncoder().encode(JSON.stringify(link));
  const packed = await readCapped(through(json, new CompressionStream("deflate")), MAX_LINK_BYTES);
  return packed ? `${SHARE_PREFIX}${toBase64Url(packed)}` : null;
}

/** Reads a fragment someone else may have written. Anything unexpected gives null, never a partial link. */
export async function decodeLink(fragment: string): Promise<SharedLink | null> {
  if (!fragment.startsWith(SHARE_PREFIX)) return null;
  const encoded = fragment.slice(SHARE_PREFIX.length);
  if (encoded.length > Math.ceil((MAX_LINK_BYTES * 4) / 3)) return null;
  const packed = fromBase64Url(encoded);
  if (!packed) return null;
  try {
    const bytes = await readCapped(through(packed, new DecompressionStream("deflate")), MAX_INFLATED_BYTES);
    if (!bytes) return null;
    const parsed = SharedLink.safeParse(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export type LinkOutcome = { ok: true; fragment: string } | { ok: false; reason: string };

/** Makes a link from an answer. It passes the same checks as one being opened, so no link is made that we refuse. */
export async function linkFor(run: AgentRun): Promise<LinkOutcome> {
  if (!run.analysis || !run.sql) return { ok: false, reason: "Only an answer can be shared." };
  const [first, ...others] = run.sources;
  const candidate = SharedLink.safeParse({
    v: 1,
    question: run.question,
    plan: run.analysis.plan,
    sql: run.sql,
    chart: run.reply?.chart ? { mark: run.reply.chart.mark, x: run.reply.chart.x, y: run.reply.chart.y } : null,
    data: [first, ...others.filter(({ table }) => run.tablesUsed.includes(table))],
    bundled: run.analysis.datasetOrigin === "bundled",
    fixes: run.appliedFixes.map(({ id }) => id),
    resultHash: run.analysis.resultHash,
    at: run.at,
  });
  if (!candidate.success) return { ok: false, reason: "This answer can't be put in a link: part of it is too long or holds hidden characters." };
  const fragment = await encodeLink(candidate.data);
  return fragment ? { ok: true, fragment } : { ok: false, reason: "This answer is too long for a link. Save it as Markdown instead." };
}

export type LinkStep =
  | { step: "open-file"; file: string; bundled: boolean }
  /** The public dataset is open, but it is no longer the one the link was made from. */
  | { step: "changed"; file: string }
  | { step: "rename"; file: string; loaded: string }
  | { step: "open-second"; file: string }
  | { step: "wait" }
  | { step: "fixes"; use: Fix[]; stop: Fix[] }
  | { step: "run"; leftOut: number };

/** What has to happen before a link's SQL can run on the loaded file. Files are matched by their bytes. */
export function nextStep(link: SharedLink, file: LoadedFile | null): LinkStep {
  const [first, second] = link.data;
  if (file?.datasetHash !== first.hash && file?.origin === "bundled" && link.bundled) return { step: "changed", file: first.file };
  if (!file || file.datasetHash !== first.hash) return { step: "open-file", file: first.file, bundled: link.bundled };
  if (file.tableName !== first.table) return { step: "rename", file: first.file, loaded: file.fileName };
  if (second) {
    const open = file.second;
    if (open?.status === "loading") return { step: "wait" };
    if (open?.status !== "ready" || open.datasetHash !== second.hash || open.tableName !== second.table) {
      return { step: "open-second", file: second.file };
    }
  }
  if (file.cleaning.updating) return { step: "wait" };
  const use = file.cleaning.fixes.filter((fix) => link.fixes.includes(fix.id) && fix.state !== "applied");
  const stop = file.cleaning.fixes.filter((fix) => !link.fixes.includes(fix.id) && fix.state === "applied");
  if (use.length > 0 || stop.length > 0) return { step: "fixes", use, stop };
  // A fix this file does not have cannot be applied, so it is counted and said, never invented.
  const known = new Set(file.cleaning.fixes.map(({ id }) => id));
  return { step: "run", leftOut: link.fixes.filter((id) => !known.has(id)).length };
}
