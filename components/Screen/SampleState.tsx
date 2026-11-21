"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSyncExternalStore, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import {
  getDataSession,
  getServerDataSession,
  removeLoadedFile,
  subscribeToDataSession,
} from "@/lib/duck/session";
import { formatBytes, formatCount } from "@/lib/format";
import { sampleDataset } from "@/lib/sample/dataset";
import { isSampleLoaded, setSampleLoaded, subscribeToSample } from "@/lib/sample-state";
import { GlyphLine } from "./parts";

const ROUTES_USING_REAL_DATA = new Set(["/dataset", "/sql", "/analyst", "/dashboard", "/pivot"]);

function useSampleLoaded() {
  return useSyncExternalStore(subscribeToSample, isSampleLoaded, () => true);
}

export function useDataSession() {
  return useSyncExternalStore(subscribeToDataSession, getDataSession, getServerDataSession);
}

export function LoadedSwitch({
  loaded,
  empty,
  real,
  realWhileLoading = false,
}: {
  loaded: ReactNode;
  empty: ReactNode;
  /** Shown instead of sample content once this screen can use the visitor's file. */
  real?: ReactNode;
  realWhileLoading?: boolean;
}) {
  const sampleLoaded = useSampleLoaded();
  const { status } = useDataSession();
  if (real && (status === "ready" || (realWhileLoading && status !== "idle"))) return real;
  return sampleLoaded || status === "ready" ? loaded : empty;
}

export function SampleNotice() {
  const sampleLoaded = useSampleLoaded();
  const { status } = useDataSession();
  const pathname = usePathname();
  const hasFile = status === "ready";

  if (hasFile && ROUTES_USING_REAL_DATA.has(pathname)) return null;
  if (status !== "idle" && pathname === "/dataset") return null;
  if (!hasFile && !sampleLoaded) return null;

  return (
    <div className="mb-24 flex flex-wrap items-center justify-between gap-x-16 gap-y-4 rounded-md border border-rule-strong bg-surface px-16 py-8">
      <GlyphLine status="warning" className="type-nav font-normal text-ink-muted">
        <strong className="font-semibold text-ink">Sample data.</strong>{" "}
        {hasFile
          ? "This screen does not use your file yet. Every figure here is an example."
          : "Every figure here is an example, not a real analysis."}
      </GlyphLine>
      {!hasFile && (
        <Button variant="quiet" size="sm" onClick={() => setSampleLoaded(false)}>
          Remove dataset
        </Button>
      )}
    </div>
  );
}

export function LoadSampleButton() {
  return <Button onClick={() => setSampleLoaded(true)}>Load this one</Button>;
}

export function LoadedPanel() {
  const sampleLoaded = useSampleLoaded();
  const session = useDataSession();
  const file = session.status === "ready" ? session.file : null;
  const hasDataset = Boolean(file) || sampleLoaded;

  return (
    <section aria-labelledby="loaded-heading" className="px-24">
      <div className="mb-8 flex items-center justify-between gap-12">
        <h2 id="loaded-heading" className="type-label text-ink-muted">
          Loaded
        </h2>
        <Link
          href="/dataset"
          aria-label={hasDataset ? "Load another dataset" : "Load a dataset"}
          className="type-button flex items-center justify-center rounded-sm border border-rule px-8 text-ink-muted pointer-coarse:min-h-target-min pointer-coarse:min-w-target-min hover:text-ink"
        >
          +
        </Link>
      </div>
      {hasDataset ? (
        <div className="type-mono-figure -mx-8 rounded-md bg-accent-wash px-8 py-8 break-words">
          <div className="text-ink">{file?.fileName ?? sampleDataset.fileName}</div>
          <div className="text-ink-muted tabular-nums">
            {file
              ? `${file.rows === null ? "size unknown" : `${formatCount(file.rows)} rows`} · ${file.columns.length} cols · ${formatBytes(file.fileBytes)}`
              : sampleDataset.detail}
          </div>
        </div>
      ) : (
        <div className="type-mono-figure rounded-md border border-dashed border-rule-strong px-12 py-8 text-ink-muted">
          Nothing loaded yet
        </div>
      )}
    </section>
  );
}

export function RemoveFileButton() {
  return (
    <Button variant="quiet" onClick={() => void removeLoadedFile()}>
      Remove this file
    </Button>
  );
}
