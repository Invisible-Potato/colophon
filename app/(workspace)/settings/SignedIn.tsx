"use client";

import { useState, useSyncExternalStore, type ReactNode } from "react";
import { PendingButton } from "@/components/Screen/PendingButton";
import { cardBox, GlyphLine, Rail, smallText } from "@/components/Screen/parts";
import { Button } from "@/components/ui/Button";
import { Table, type TableColumn } from "@/components/ui/Table";
import { dailyQuestionCap } from "@/lib/limits";
import type { StatusKind } from "@/lib/status";
import { SettingRow } from "./SettingRow";
import { ThemeSetting } from "./ThemeSetting";

const accountNote = "Accounts are not connected yet.";

function subscribeToMotion(onChange: () => void) {
  const query = window.matchMedia("(prefers-reduced-motion: reduce)");
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function Card({ label, title, intro, children }: { label: string; title: string; intro?: string; children: ReactNode }) {
  return (
    <Rail label={label}>
      <section className={`px-24 pt-24 pb-8 ${cardBox}`}>
        <div className="pb-12">
          <h2 className="type-display-answer font-medium">{title}</h2>
          {intro && <p className="type-nav mt-4 max-w-measure-prose font-normal text-ink-muted">{intro}</p>}
        </div>
        {children}
      </section>
    </Rail>
  );
}

type DataPath = { what: string; where: string; leaves: "No" | "Yes"; status: StatusKind };

export function SignedIn({ onBack }: { onBack: () => void }) {
  const [ownKey, setOwnKey] = useState(false);
  const reducedMotion = useSyncExternalStore(subscribeToMotion, prefersReducedMotion, () => false);

  const paths: readonly DataPath[] = [
    { what: "Files you open", where: "Read in this tab, queried in this tab", leaves: "No", status: "good" },
    { what: "Your question", where: "Sent to the model with the column names and types", leaves: "Yes", status: "warning" },
    { what: "Row values", where: "Not included in a request, and a test in CI checks it", leaves: "No", status: "good" },
    {
      what: "Analyses and pins",
      where: "Synced to your account, encrypted in this browser first",
      leaves: "Yes",
      status: "warning",
    },
    { what: "Scans in OCR", where: "Read by a worker on this device", leaves: "No", status: "good" },
    { what: "A database import", where: "Connection and result rows pass through our server", leaves: "Yes", status: "serious" },
  ];

  const pathColumns: readonly TableColumn<DataPath>[] = [
    { key: "what", header: "What", cell: (row) => row.what, font: "text", rowHeader: true, wrap: true },
    { key: "where", header: "Where it goes", cell: (row) => row.where, font: "text", tone: "muted", wrap: true },
    {
      key: "leaves",
      header: "Leaves this device",
      align: "right",
      font: "text",
      cell: (row) => (
        <span className="inline-flex justify-end">
          <GlyphLine status={row.status} glyph={row.leaves === "Yes" ? "→" : "✓"} className="type-body-compact text-ink">
            {row.leaves}
          </GlyphLine>
        </span>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-32">
      <h1 className="sr-only">Settings, signed in</h1>
      <Rail>
        <div className="flex flex-wrap items-center justify-between gap-12 rounded-md border border-rule-strong bg-surface px-16 py-8">
          <GlyphLine status="warning" className="type-nav font-normal text-ink-muted">
            <strong className="font-semibold text-ink">Example account.</strong> This previews the signed-in
            page. You are not signed in.
          </GlyphLine>
          <Button variant="quiet" size="sm" onClick={onBack}>
            Back to signed out
          </Button>
        </div>
      </Rail>

      <Card
        label="ACCOUNT"
        title="Account"
        intro="Login exists for one reason: to carry your work between devices. Signed out, the workspace still runs on the bundled datasets."
      >
        <SettingRow title="Signed in" description="you@example.com · with Google · since 14 November">
          <PendingButton note={accountNote}>Sign out</PendingButton>
        </SettingRow>
        <SettingRow title="Password" description="Set an email password so you can sign in without Google.">
          <PendingButton note={accountNote}>Add a password</PendingButton>
        </SettingRow>
      </Card>

      <Card label="YOUR" title="Your work">
        <SettingRow
          title="What syncs"
          description={
            <>
              Your questions and answers, pinned charts, column meanings and cleaning recipes.{" "}
              <span className="text-ink">Dataset files never sync.</span> A recipe replays on the file you open.
            </>
          }
        >
          <GlyphLine status="good" className="type-nav font-normal text-ink">
            On
          </GlyphLine>
        </SettingRow>
        <SettingRow
          title="Encrypted before it leaves"
          description="A passphrase only you know encrypts your synced work in this browser before it is sent. Lose it and the synced work cannot be recovered, not by us either."
        >
          <GlyphLine status="good" className="type-nav font-normal text-ink">
            Passphrase set
          </GlyphLine>
        </SettingRow>
        <SettingRow title="This device" description="Chrome on Windows · 12 analyses, 4 pins, 2 cleaning recipes held here">
          <PendingButton note={accountNote}>Sync now</PendingButton>
        </SettingRow>
        <SettingRow
          title="Clear my data"
          description="Removes everything synced and everything held in this browser. Takes effect immediately and cannot be undone."
        >
          <PendingButton variant="danger" note={accountNote}>
            Clear everything
          </PendingButton>
        </SettingRow>
      </Card>

      <Card
        label="ASK"
        title="Questions and keys"
        intro="The free tier is capped so the bill cannot run away. Your own key removes the cap and takes our server out of the path."
      >
        <SettingRow
          title="Questions today"
          description={
            <>
              {ownKey ? "No cap while your own key is in use." : `0 of ${dailyQuestionCap} used.`} Resets at midnight,
              your time. Pivot tables, SQL Lab and OCR do not count, because none of them calls the model.
            </>
          }
        >
          <div className="flex items-center gap-12">
            <div aria-hidden="true" className={`h-8 w-96 rounded-pill ${ownKey ? "bg-good" : "bg-rule"}`} />
            <span className="type-mono-figure text-ink-muted">
              {ownKey ? "no cap" : `0 / ${dailyQuestionCap}`}
            </span>
          </div>
        </SettingRow>
        <SettingRow
          title="Use your own key"
          description={
            ownKey
              ? "On. The cap is lifted and questions are billed to you by the provider. We never see the key or the question."
              : "Off. Questions go through our server to the provider, inside the daily cap above."
          }
        >
          <Button variant={ownKey ? "primary" : "secondary"} onClick={() => setOwnKey((value) => !value)}>
            {ownKey ? "Using your key" : "Add a key"}
          </Button>
        </SettingRow>
        {ownKey && (
          <div className="pb-16">
            <div className="flex flex-wrap items-center gap-12 rounded-sm border border-rule bg-surface-sunk p-12">
              <span className="type-mono-figure text-ink-muted">API key</span>
              <span className="type-mono-figure min-w-0 flex-[1_1_var(--sidebar-width)]">Example only, no key is stored</span>
              <Button onClick={() => setOwnKey(false)}>Remove</Button>
            </div>
            <div className="mt-8 max-w-measure-prose">
              <GlyphLine status="good">
                Held in memory for this tab only: not written to disk, not synced and not sent to our server. It
                goes straight from this browser to the provider. Closing the tab forgets it.
              </GlyphLine>
            </div>
          </div>
        )}
        <SettingRow title="Model" description="One model per build, chosen when the app is deployed.">
          <span className="type-mono-figure text-ink-muted">set by the app</span>
        </SettingRow>
      </Card>

      <Card label="LOOK" title="Appearance">
        <SettingRow title="Theme" description="Follows your system setting unless you choose one.">
          <ThemeSetting />
        </SettingRow>
        <SettingRow
          title="Motion"
          description={
            reducedMotion
              ? "Taken from your system setting. Yours asks for reduced motion, so animations are off and nothing here depends on movement to be understood."
              : "Taken from your system setting. Animations are on, and nothing here depends on movement to be understood."
          }
        >
          <span className="type-mono-figure text-ink-muted">{reducedMotion ? "reduced" : "full"}</span>
        </SettingRow>
        <SettingRow
          title="Row limit warning"
          description="Warn before opening a file bigger than this, since the whole thing is read in this tab."
        >
          <span className="type-mono-figure">[ROW LIMIT]</span>
        </SettingRow>
      </Card>

      <Rail label="WHERE">
        <section className="rounded-lg border border-rule p-24">
          <h2 className="type-display-answer font-medium">Where your data actually goes</h2>
          <p className="type-nav mt-4 mb-16 max-w-measure-prose font-normal text-ink-muted">
            One row per thing that could leave this device. This table is the product’s central claim, so it is
            stated here as well as on each page.
          </p>
          <Table label="Where your data goes" columns={pathColumns} rows={paths} rowKey={(row) => row.what} />
        </section>
      </Rail>

      <div className="border-t border-rule pt-24">
        <Rail>
          <div className="flex flex-wrap items-center justify-between gap-16">
            <div>
              <h2 className="type-body-compact font-medium text-critical">Delete my account</h2>
              <p className={`mt-4 max-w-measure-prose ${smallText}`}>
                The account and everything synced to it. Files on this device are yours and are not touched.
              </p>
            </div>
            <PendingButton variant="danger" note={accountNote}>
              Delete account
            </PendingButton>
          </div>
        </Rail>
      </div>
    </div>
  );
}
