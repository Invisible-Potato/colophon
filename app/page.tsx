import Link from "next/link";
import { AgentLoopDemo } from "@/components/Landing/AgentLoopDemo";
import { SiteHeader, siteContainer as container } from "@/components/Landing/SiteHeader";
import { ButtonLink } from "@/components/ui/Button";
import { landingStats, landingSteps, landingTools } from "@/lib/landing";

const cardGrid = "grid grid-cols-[repeat(auto-fit,minmax(min(100%,var(--sidebar-width)),1fr))]";

export default function LandingPage() {
  return (
    <div className="flex flex-1 flex-col">
      <SiteHeader />

      <main className="flex flex-col gap-64 pb-64">
        <section className={`${container} flex flex-col items-center gap-24 pt-64 text-center`}>
          <p className="type-label inline-flex items-center gap-8 rounded-pill border border-rule px-16 py-8 text-ink-muted">
            <span aria-hidden="true" className="size-8 shrink-0 rounded-pill bg-good" />
            Three public datasets loaded · try it without an account
          </p>
          <h1 className="type-display-title gutter:type-display-hero">
            Ask your data.
            <br />
            <span className="text-ink-muted">Get the receipts.</span>
          </h1>
          <p className="max-w-measure-prose text-ink-muted">
            Ask a question in plain English. Get the SQL, the rows behind every figure, the exact bytes
            that left your device, and the checks the agent ran.
          </p>
          <div className="flex flex-wrap justify-center gap-12">
            <ButtonLink href="/analyst">Ask a question</ButtonLink>
            <ButtonLink href="/accuracy" variant="secondary">
              See how often it is right
            </ButtonLink>
          </div>
          <p className="type-mono-figure text-ink-faint">
            Free · no subscription · files you open are read on this device
          </p>
        </section>

        <div className={`${container} flex flex-col gap-16`}>
          <AgentLoopDemo />
          <p className="type-mono-figure text-center text-ink-faint">
            Reads CSV · TSV · JSON · Parquet, in your browser
          </p>
        </div>

        <section aria-label="At a glance" className={container}>
          <dl className={`${cardGrid} gap-x-32 border-y border-rule`}>
            {landingStats.map((stat) => (
              <div key={stat.figure} className="flex flex-col-reverse justify-end gap-8 py-32">
                <dt className="type-label text-ink-muted">{stat.label}</dt>
                <dd className="type-mono-stat">{stat.figure}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section id="how" aria-labelledby="how-heading" className={`${container} flex flex-col gap-24`}>
          <h2 id="how-heading" className="type-display-title">
            Three steps, in the order analysis happens.
          </h2>
          <ol className={`${cardGrid} gap-24`}>
            {landingSteps.map((step) => (
              <li key={step.n} className="rounded-card border border-rule bg-surface p-24 shadow-card">
                <span className="type-mono-figure block text-accent">{step.n}</span>
                <h3 className="type-display-answer mt-8 font-medium">{step.title}</h3>
                <p className="type-body-compact mt-8 text-ink-muted">{step.text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="tools-heading" className={`${container} flex flex-col gap-24`}>
          <h2 id="tools-heading" className="type-display-title">
            What is in the workspace.
          </h2>
          <ul
            className={`${cardGrid} overflow-hidden rounded-card border-t border-l border-rule bg-surface shadow-card`}
          >
            {landingTools.map((tool) => (
              <li key={tool.href} className="flex border-r border-b border-rule">
                {/* The rounded box clips outside rings, so this ring sits inside the cell. */}
                <Link
                  href={tool.href}
                  className="block w-full p-24 text-ink hover:bg-accent-wash-soft hover:text-ink focus-visible:-outline-offset-2"
                >
                  <span className="type-body-compact block font-semibold">{tool.title}</span>
                  <span className="type-label mt-4 block font-normal text-ink-muted">{tool.text}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </main>

      <footer className="border-t border-rule">
        <div className={`${container} flex flex-wrap items-baseline justify-between gap-x-32 gap-y-12 py-32`}>
          <p className="type-body-compact max-w-measure-prose text-ink-muted">
            Files you open are read on this device. A database import passes through our server, and
            that page says so. Your question and the column names are sent when you ask, and every byte
            of that is printed on the answer.
          </p>
          <p className="type-mono-figure text-ink-faint">Public demo data only</p>
        </div>
      </footer>
    </div>
  );
}
