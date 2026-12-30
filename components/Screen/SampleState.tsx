"use client";

import Link from "next/link";
import { useEffect, useSyncExternalStore, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { preloadBundled, reloadBundled } from "@/lib/bundled";
import {
  getDataSession,
  getServerDataSession,
  LOAD_STAGES,
  removeLoadedFile,
  subscribeToDataSession,
} from "@/lib/duck/session";
import { formatBytes, formatCount } from "@/lib/format";
import { isSampleLoaded, setSampleLoaded, subscribeToSample } from "@/lib/sample-state";
import { compactMuted, Rail, smallText } from "./parts";

function useSampleLoaded() {
  return useSyncExternalStore(subscribeToSample, isSampleLoaded, () => true);
}

export function useDataSession() {
  return useSyncExternalStore(subscribeToDataSession, getDataSession, getServerDataSession);
}

/** Opens the bundled dataset on a first visit to the workspace, unless the visitor removed it. */
export function Preload() {
  const sampleLoaded = useSampleLoaded();
  const { status } = useDataSession();
  useEffect(() => {
    if (sampleLoaded && status === "idle") preloadBundled();
  }, [sampleLoaded, status]);
  return null;
}

/** Removes whatever is loaded and keeps it removed, so the empty boards show until the visitor loads again. */
function removeDataset() {
  setSampleLoaded(false);
  void removeLoadedFile();
}

export function LoadingFile({ fileName, stage }: { fileName: string; stage: number }) {
  const stageNumber = stage + 1;
  return (
    <Rail>
      <section aria-labelledby="loading-heading" className="rounded-lg border border-rule bg-surface p-24 shadow-card">
        <h1 id="loading-heading" className="type-display-title break-words">
          Loading {fileName}
        </h1>
        <p role="status" className={`mt-8 ${compactMuted}`}>
          Step {stageNumber} of {LOAD_STAGES.length}: {LOAD_STAGES[stage]}
        </p>
        <progress
          aria-label="Loading progress"
          value={stageNumber}
          max={LOAD_STAGES.length}
          className="mt-16 h-8 w-full overflow-hidden rounded-pill accent-accent"
        />
        <p className={`mt-8 ${smallText}`}>The file is read in this tab. You can keep using the page.</p>
      </section>
    </Rail>
  );
}

/** A workspace page shows the loaded file, or that file opening, or its empty board. Never sample figures. */
export function LoadedSwitch({
  empty,
  real,
  realWhileLoading = false,
}: {
  empty: ReactNode;
  real: ReactNode;
  realWhileLoading?: boolean;
}) {
  const sampleLoaded = useSampleLoaded();
  const session = useDataSession();
  const { status } = session;
  if (status === "ready") return real;
  if (realWhileLoading && status !== "idle") return real;
  if (status === "loading") return <LoadingFile fileName={session.fileName} stage={session.stage} />;
  // The moment before the preload starts.
  if (status === "idle" && sampleLoaded) return <LoadingFile fileName="the public dataset" stage={0} />;
  return empty;
}

export function LoadSampleButton() {
  return (
    <Button
      onClick={() => {
        setSampleLoaded(true);
        reloadBundled();
      }}
    >
      Load this one
    </Button>
  );
}

/** The open file's name, for the bar a narrow window shows in place of the panel below. */
export function LoadedName() {
  const session = useDataSession();
  if (session.status !== "ready" && session.status !== "loading") return null;
  return (
    <p className="type-mono-figure truncate text-ink-muted gutter:hidden">
      {session.status === "ready" ? session.file.fileName : `opening ${session.fileName}`}
    </p>
  );
}

export function LoadedPanel() {
  const session = useDataSession();
  const file = session.status === "ready" ? session.file : null;
  const opening = session.status === "loading" ? session.fileName : null;
  const hasDataset = Boolean(file) || Boolean(opening);

  return (
    <section aria-labelledby="loaded-heading" className="px-16 gutter:px-24">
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
          <div className="text-ink">{file?.fileName ?? opening}</div>
          <div className="text-ink-muted tabular-nums">
            {file
              ? `${file.rows === null ? "size unknown" : `${formatCount(file.rows)} rows`} · ${file.columns.length} cols · ${formatBytes(file.fileBytes)}`
              : "opening…"}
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
    <Button variant="quiet" onClick={removeDataset}>
      Remove this file
    </Button>
  );
}
