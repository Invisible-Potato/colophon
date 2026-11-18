"use client";

import { PendingButton } from "@/components/Screen/PendingButton";
import {
  cardBox,
  compactMuted,
  Rail,
  revealAfter,
  screenStack,
  slotBox,
  smallText,
  strongText,
} from "@/components/Screen/parts";
import { Button, ButtonLink } from "@/components/ui/Button";
import { dailyQuestionCap } from "@/lib/limits";
import { SettingRow } from "./SettingRow";
import { ThemeSetting } from "./ThemeSetting";

const gains = [
  {
    title: "Your answers come back",
    text: "Every question, its SQL and its receipts, kept as a list you can return to.",
  },
  {
    title: "Pins and dashboards survive",
    text: "Charts you pinned stay pinned, and the dashboard rebuilds itself when you load the same file again.",
  },
  {
    title: "Cleaning recipes replay",
    text: "The fixes you made to a messy file are remembered and reapplied. The file itself is not synced.",
  },
];

export function SignedOut({ onPreview }: { onPreview: () => void }) {
  return (
    <div className={screenStack}>
      <Rail label="ACCOUNT">
        <div className={`reveal flex flex-wrap items-center justify-between gap-16 p-24 ${cardBox}`}>
          <div>
            <h1 className="type-display-title">Not signed in.</h1>
            <p className={`mt-4 max-w-measure-prose ${compactMuted}`}>
              Everything works without an account, but you lose your work when you close the tab. An
              account carries it to your next device, encrypted with a passphrase you set.
            </p>
          </div>
          <div className="flex flex-wrap gap-8">
            <ButtonLink href="/signin" size="lg">
              Create an account
            </ButtonLink>
            <ButtonLink href="/signin" size="lg" variant="secondary">
              Sign in
            </ButtonLink>
            <Button variant="quiet" size="lg" onClick={onPreview}>
              Preview signed-in page
            </Button>
          </div>
        </div>
      </Rail>

      <Rail label="GAIN">
        <ul className="tile-grid gap-16">
          {gains.map((gain, index) => (
            <li key={gain.title} style={revealAfter(index * 90)} className={`reveal p-24 ${slotBox}`}>
              <h2 className={strongText}>{gain.title}</h2>
              <p className={`mt-4 ${smallText}`}>{gain.text}</p>
            </li>
          ))}
        </ul>
      </Rail>

      <Rail label="NOW">
        <div className={`reveal px-24 pt-24 pb-8 ${cardBox}`}>
          <h2 className="type-display-answer pb-12 font-medium">What you can set without an account</h2>
          <SettingRow
            title="Theme"
            description="Kept in this browser, so it survives a reload but not a new device."
          >
            <ThemeSetting />
          </SettingRow>
          <SettingRow
            title="Questions today"
            description={`0 of ${dailyQuestionCap} used, counted against this browser rather than an account. Sign in and the count follows you instead.`}
          >
            <div className="flex items-center gap-12">
              <div aria-hidden="true" className="h-8 w-96 rounded-pill bg-rule" />
              <span className="type-mono-figure text-ink-muted">0 / {dailyQuestionCap}</span>
            </div>
          </SettingRow>
          <SettingRow
            title="Use your own key"
            description="Works signed out. Held in memory for this tab only, then forgotten."
          >
            <PendingButton note="Not connected yet. This arrives with the Analyst.">Add a key</PendingButton>
          </SettingRow>
          <SettingRow
            title="Clear this browser"
            description="Datasets you opened, column meanings and cleaning recipes held locally."
          >
            <PendingButton variant="danger" note="Nothing is stored yet, so there is nothing to clear.">
              Clear
            </PendingButton>
          </SettingRow>
        </div>
      </Rail>
    </div>
  );
}
