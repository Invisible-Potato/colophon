"use client";

import {
  cardBox,
  compactMuted,
  GlyphLine,
  Rail,
  revealAfter,
  screenStack,
  strongText,
} from "@/components/Screen/parts";
import { Button, ButtonLink } from "@/components/ui/Button";
import type { StatusKind } from "@/lib/status";
import { RelayNotice } from "./RelayNotice";

const csvReasons = [
  "The file is read in this tab and no part of it is transmitted.",
  "Works signed out, and works with no key.",
  "You see exactly what you are loading before you load it.",
];

const relayFacts: { status: StatusKind; glyph?: string; text: string }[] = [
  { status: "serious", glyph: "→", text: "Credentials and result rows pass through our relay in memory." },
  { status: "good", text: "Nothing is stored or logged from your data, only the shape of the request." },
  { status: "good", text: "One statement, read-only, row-limited. The connection closes when it finishes." },
];

const optionCard = "reveal flex flex-[1_1_var(--sidebar-width)] flex-col items-start gap-12 p-24";

export function Start({ onSetUp }: { onSetUp: () => void }) {
  return (
    <div className={screenStack}>
      <h1 className="sr-only">Data Sources</h1>

      <RelayNotice />

      <Rail label="CHOOSE">
        <div className="flex flex-wrap items-stretch gap-16">
          <section className={`${optionCard} ${cardBox}`}>
            <p className="type-mono-eyebrow text-good">RECOMMENDED · READ ON THIS DEVICE</p>
            <h2 className="type-display-title">Export a CSV and open it</h2>
            <p className={`max-w-measure-prose ${compactMuted}`}>
              Run the export your database already has, then drop the file on the Dataset page. You get
              the cleaning step, the profile and every answer with its receipts, with no relay involved.
            </p>
            <div className="flex flex-col gap-8">
              {csvReasons.map((reason) => (
                <GlyphLine key={reason} status="good">
                  {reason}
                </GlyphLine>
              ))}
            </div>
            <span className="mt-8">
              <ButtonLink href="/dataset" size="lg">
                Go to Dataset
              </ButtonLink>
            </span>
          </section>

          <section
            style={revealAfter(120)}
            className={`${optionCard} rounded-lg border border-rule-strong bg-surface-inset`}
          >
            <p className="type-mono-eyebrow text-serious">THE RELAY · ROWS PASS THROUGH OUR SERVER</p>
            <h2 className="type-display-title">Connect a database</h2>
            <p className={`max-w-measure-prose ${compactMuted}`}>
              For when an export is not practical. One read-only import, relayed to this tab, then the
              connection closes and the rest is local. You acknowledge the relay before it runs.
            </p>
            <div className="flex flex-col gap-8">
              {relayFacts.map((fact) => (
                <GlyphLine key={fact.text} status={fact.status} glyph={fact.glyph}>
                  {fact.text}
                </GlyphLine>
              ))}
            </div>
            <div className="mt-8 flex flex-wrap items-center gap-12">
              <Button size="lg" onClick={onSetUp}>
                Set up a connection
              </Button>
              <span className="type-mono-figure text-ink-faint">Postgres · MySQL</span>
            </div>
          </section>
        </div>
      </Rail>

      <Rail label="WHY">
        <div style={revealAfter(200)} className="reveal rounded-lg border border-rule p-24">
          <h2 className={strongText}>Why this page exists at all, given the rest of the product</h2>
          <p className="type-nav mt-8 max-w-measure-prose font-normal text-ink-muted">
            Because refusing it would be a claim rather than a design. No other page sends your rows
            through a server, so the interesting problem is what to do with the one job that has to. The
            answer here is to scope it to a single import, state the cost in the interface rather than a
            policy, keep nothing afterwards, and mark any answer that used this path. The page is a
            demonstration of a relay, not a data processor. It is not for a database of personal records,
            and it says so where you would type the host name.
          </p>
        </div>
      </Rail>
    </div>
  );
}
