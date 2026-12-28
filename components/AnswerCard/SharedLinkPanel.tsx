"use client";

import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { compactMuted, Rail, smallText } from "@/components/Screen/parts";
import { useDataSession } from "@/components/Screen/SampleState";
import { Button, ButtonLink } from "@/components/ui/Button";
import { contextFor } from "@/lib/agent/context";
import { replayLink } from "@/lib/agent/replay";
import type { AgentRun } from "@/lib/agent/run";
import { reloadBundled } from "@/lib/bundled";
import { describeFix } from "@/lib/clean/detect";
import { applyOnlyFixes, runSql, type LoadedFile } from "@/lib/duck/session";
import { isSampleLoaded, setSampleLoaded } from "@/lib/sample-state";
import { nextStep, type LinkStep, type SharedLink } from "@/lib/share";
import { closeLink, getOpenedLink, getServerOpenedLink, subscribeToOpenedLink } from "@/lib/shared-link";
import type { Fix } from "@/lib/types";
import { RunCard } from "./RunCard";

function Frame({ question, children }: { question?: string; children: ReactNode }) {
  return (
    <Rail>
      <section aria-labelledby="shared-heading" className="flex flex-col gap-12 rounded-lg border border-rule bg-surface p-24 shadow-card">
        <div className="flex flex-wrap items-baseline justify-between gap-16">
          <h2 id="shared-heading" className="type-display-title">
            An answer from a link.
          </h2>
          <Button variant="quiet" size="sm" onClick={closeLink}>
            Close it
          </Button>
        </div>
        {question && <p className="max-w-measure-prose break-words text-ink">{question}</p>}
        {children}
      </section>
    </Rail>
  );
}

function FixNames({ title, fixes }: { title: string; fixes: readonly Fix[] }) {
  if (fixes.length === 0) return null;
  return (
    <p className={compactMuted}>
      <span className="font-medium text-ink">{title}</span>{" "}
      {fixes.map((fix) => `${describeFix(fix).actionLabel} (${fix.column === "*" ? "all rows" : fix.column})`).join(", ")}
    </p>
  );
}

function Step({ step, replaces }: { step: Exclude<LinkStep, { step: "run" }>; replaces: string | null }) {
  switch (step.step) {
    case "wait":
      return (
        <p role="status" className={compactMuted}>
          Waiting for the file to be ready.
        </p>
      );
    case "changed":
      return (
        <p className={compactMuted}>
          This site&apos;s public dataset has changed since the link was made, so the same answer can no longer be computed.
        </p>
      );
    case "open-file":
      return step.bundled ? (
        <>
          <p className={compactMuted}>
            It reads this site&apos;s public dataset, {step.file}.{replaces && ` Opening it closes ${replaces}.`}
          </p>
          <div>
            <Button
              variant="primary"
              onClick={() => {
                setSampleLoaded(true);
                reloadBundled();
              }}
            >
              Open the public dataset
            </Button>
          </div>
        </>
      ) : (
        <>
          <p className={compactMuted}>
            It reads {step.file}, and a link never carries a file. If you have that file, open it on the Dataset page and come
            back here. A copy that differs in any way won&apos;t do.
          </p>
          <div>
            <ButtonLink href="/dataset">Go to Dataset</ButtonLink>
          </div>
        </>
      );
    case "rename":
      return (
        <p className={compactMuted}>
          You have the right file open, but it is called {step.loaded}. The SQL looks for {step.file}, so rename your copy to
          that and open it again.
        </p>
      );
    case "open-second":
      return (
        <>
          <p className={compactMuted}>It also reads {step.file}. Add that file as the second table on the Dataset page, then come back here.</p>
          <div>
            <ButtonLink href="/dataset">Go to Dataset</ButtonLink>
          </div>
        </>
      );
    case "fixes":
      return null;
  }
}

function Replay({ link, file, leftOut }: { link: SharedLink; file: LoadedFile; leftOut: number }) {
  const [run, setRun] = useState<AgentRun | null>(null);
  useEffect(() => {
    let stale = false;
    void replayLink(link, contextFor(file), { run: runSql }, leftOut).then((done) => {
      if (!stale) setRun(done);
    });
    return () => {
      stale = true;
    };
    // Mounted with a key that changes when the link, the file or its fixes do, so once is enough.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!run) {
    return (
      <Frame question={link.question}>
        <p role="status" className={compactMuted}>
          Computing it again in this tab…
        </p>
      </Frame>
    );
  }
  return (
    <section aria-label="Answer from a link" className="flex flex-col gap-8">
      <div className="flex flex-wrap items-center justify-between gap-16">
        <p role="status" className={smallText}>
          From a link, computed again here. Nothing was sent.
        </p>
        <Button variant="quiet" size="sm" onClick={closeLink}>
          Close it
        </Button>
      </div>
      <RunCard run={run} />
    </section>
  );
}

/** Shown above the Analyst when this tab was opened with a share link. Opening one never asks the model. */
export function SharedLinkPanel() {
  const opened = useSyncExternalStore(subscribeToOpenedLink, getOpenedLink, getServerOpenedLink);
  const session = useDataSession();
  if (opened.status === "none") return null;
  if (opened.status === "invalid") {
    return (
      <Frame>
        <p className={compactMuted}>This link can&apos;t be opened. It is incomplete, or it was changed after it was made. Nothing was run.</p>
      </Frame>
    );
  }

  const { link } = opened;
  const file = session.status === "ready" ? session.file : null;
  // On a first visit the public dataset is about to open by itself.
  const opening = session.status === "loading" || (session.status === "idle" && isSampleLoaded());
  const step: LinkStep = opening ? { step: "wait" } : nextStep(link, file);
  if (step.step === "run" && file) {
    const fixes = file.cleaning.fixes.filter(({ state }) => state === "applied").map(({ id }) => id);
    return <Replay key={JSON.stringify([link, file.datasetHash, fixes])} link={link} file={file} leftOut={step.leftOut} />;
  }
  if (step.step === "fixes") {
    return (
      <Frame question={link.question}>
        <p className={compactMuted}>
          It was computed with other fixes than the ones in force here. Using its fixes replaces your own choices for this
          file, as if you had made them on the Dataset page.
        </p>
        <FixNames title="Turns on:" fixes={step.use} />
        <FixNames title="Turns off:" fixes={step.stop} />
        <div>
          <Button variant="primary" onClick={() => void applyOnlyFixes(link.fixes)}>
            Use the link&apos;s fixes
          </Button>
        </div>
      </Frame>
    );
  }
  return (
    <Frame question={link.question}>
      <Step step={step as Exclude<LinkStep, { step: "run" }>} replaces={file?.fileName ?? null} />
    </Frame>
  );
}
