"use client";

import Link from "next/link";
import { useState } from "react";
import { BarList } from "@/components/Screen/BarList";
import { compactMuted, GlyphLine, Rail, smallText, strongText } from "@/components/Screen/parts";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { sampleKpis, samplePins, sampleRegions } from "@/lib/sample/reporting";

const tile = "card-lift rounded-lg border border-rule bg-surface p-24 shadow-raised";
const evidenceLinks = "type-label flex gap-16 font-normal";

function EvidenceLinks() {
  return (
    <div className={evidenceLinks}>
      <Link href="/analyst">See the query</Link>
      <Link href="/analyst">See the rows</Link>
    </div>
  );
}

function PriceChart() {
  return (
    <svg
      viewBox="0 0 600 240"
      role="img"
      aria-label="Line chart: average rice price rose from 48.20 pesos in January to 64.60 in September 2025"
      className="mt-12 block h-auto w-full"
    >
      <path d="M44 30H590M44 80H590M44 130H590M44 180H590" className="stroke-rule" />
      <path d="M44 205H590" className="stroke-rule-strong" />
      <g className="fill-ink-faint font-mono" fontSize="12">
        <text x="6" y="34">65</text>
        <text x="6" y="84">60</text>
        <text x="6" y="134">55</text>
        <text x="6" y="184">50</text>
        <text x="44" y="226">Jan</text>
        <text x="180" y="226">Mar</text>
        <text x="317" y="226">May</text>
        <text x="453" y="226">Jul</text>
        <text x="566" y="226">Sep</text>
      </g>
      <path
        d="M44 198 L112 190 L180 176 L249 150 L317 138 L385 104 L453 82 L522 58 L590 34"
        fill="none"
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
        className="draw-line stroke-chart-primary"
      />
      <circle cx="590" cy="34" r="4.5" strokeWidth="2" className="fill-chart-primary stroke-surface" />
      <g className="fill-ink font-mono" fontSize="13">
        <text x="586" y="20" textAnchor="end">64.60</text>
        <text x="50" y="186">48.20</text>
      </g>
    </svg>
  );
}

export function Loaded() {
  const [period, setPeriod] = useState("2025");
  const [pins, setPins] = useState(samplePins);

  return (
    <div className="flex flex-col gap-48">
      <Rail>
        <div className="flex flex-wrap items-end justify-between gap-16">
          <div>
            <h1 className="type-display-title">Food prices, Philippines</h1>
            <p className={`mt-4 ${compactMuted}`}>Rice (regular milled) · all regions · Jan–Sep 2025</p>
          </div>
          <div className="flex flex-wrap gap-8">
            {["2025", "All years"].map((option) => (
              <Chip key={option} selected={period === option} onClick={() => setPeriod(option)}>
                {option}
              </Chip>
            ))}
            <Chip>Commodity: Rice</Chip>
            <Chip>Region: All</Chip>
          </div>
        </div>
      </Rail>

      <Rail label="KEY">
        <ul className="tile-grid gap-16">
          {sampleKpis.map((kpi) => (
            <li key={kpi.label} className={tile}>
              <p className="type-label text-ink-muted">{kpi.label}</p>
              <p className="type-mono-stat mt-8 tabular-nums">{kpi.figure}</p>
              <p className={`mt-4 flex items-baseline gap-4 ${smallText}`}>
                <span aria-hidden="true">{kpi.arrow}</span>
                {kpi.delta}
              </p>
              <Link href="/analyst" className="type-label mt-12 inline-block font-normal">
                See the query
              </Link>
            </li>
          ))}
        </ul>
      </Rail>

      <Rail label="AUTO">
        <div className="mb-16 flex flex-wrap items-baseline justify-between gap-16">
          <h2 className="type-label">Built from your data</h2>
          <p className={smallText}>Chosen from the column types and meanings you confirmed</p>
        </div>
        <div className="flex flex-wrap gap-16">
          <figure className={`min-w-0 flex-[3_1_var(--sidebar-width)] ${tile}`}>
            <figcaption className="flex flex-wrap items-baseline justify-between gap-12">
              <span className={strongText}>Average rice price by month, 2025</span>
              <span className="type-mono-figure text-ink-faint">PHP per kg</span>
            </figcaption>
            <PriceChart />
            <div className="mt-8">
              <EvidenceLinks />
            </div>
          </figure>
          <figure className={`flex min-w-0 flex-[2_1_var(--sidebar-width)] flex-col gap-12 ${tile}`}>
            <figcaption className={strongText}>Average price by region, Sep 2025</figcaption>
            <BarList bars={sampleRegions} />
            <div className="mt-auto">
              <EvidenceLinks />
            </div>
          </figure>
        </div>
      </Rail>

      <Rail label="PINNED">
        <div className="mb-16 flex flex-wrap items-baseline justify-between gap-16">
          <h2 className="type-label">Pinned from the Analyst</h2>
          <p className={smallText}>Each one re-runs on the loaded data when you open this page</p>
        </div>
        {pins.length === 0 ? (
          <p className={compactMuted}>Nothing pinned. Pin a chart from any Analyst answer.</p>
        ) : (
          <div className="flex flex-wrap gap-16">
            {pins.map((pin) => (
              <figure key={pin.id} className={`flex min-w-0 flex-[1_1_var(--sidebar-width)] flex-col gap-12 ${tile}`}>
                <figcaption>
                  <p className={smallText}>You asked</p>
                  <p className="type-display-answer">{pin.question}</p>
                </figcaption>
                <BarList bars={pin.bars} />
                <div className="flex flex-wrap items-center justify-between gap-12 border-t border-rule pt-12">
                  <span className="type-mono-figure text-ink-faint">{pin.meta}</span>
                  <span className="flex items-center gap-8">
                    <Link href="/analyst" className="type-label font-normal">
                      Open the answer
                    </Link>
                    <Button
                      variant="quiet"
                      size="sm"
                      aria-label={`Unpin ${pin.question}`}
                      onClick={() => setPins((all) => all.filter((item) => item.id !== pin.id))}
                    >
                      Unpin
                    </Button>
                  </span>
                </div>
              </figure>
            ))}
          </div>
        )}
      </Rail>

      <div className="border-t border-rule pt-24">
        <Rail>
          <div className="flex flex-wrap items-center justify-between gap-16">
            <GlyphLine status="good">
              Everything here was computed after 3 fixes to the data.{" "}
              <Link href="/dataset" className="underline">
                See them
              </Link>
            </GlyphLine>
            <ButtonLink href="/reports" size="lg">
              Create a report
            </ButtonLink>
          </div>
        </Rail>
      </div>
    </div>
  );
}
