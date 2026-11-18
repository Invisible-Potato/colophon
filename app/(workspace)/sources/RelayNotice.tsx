import Link from "next/link";
import { Rail } from "@/components/Screen/parts";

export function RelayNotice() {
  return (
    <Rail>
      <div className="reveal flex flex-wrap items-start justify-between gap-16 rounded-lg border border-l-4 border-rule-strong border-l-serious bg-surface-inset px-24 py-16">
        <div className="flex min-w-0 flex-[1_1_var(--sidebar-width)] items-baseline gap-8">
          <span aria-hidden="true" className="text-serious">
            →
          </span>
          <div>
            <h2 className="font-semibold">
              This is the only page in Colophon where your rows pass through our server.
            </h2>
            <p className="type-nav mt-4 max-w-measure-prose font-normal text-ink-muted">
              A browser cannot open a Postgres or MySQL socket, so the query and the rows it returns are
              relayed by us. Files, pivots, SQL Lab and OCR read your data on this device. The page says so
              here rather than in a policy.
            </p>
          </div>
        </div>
        <Link href="/dataset" className="type-nav">
          Export a CSV instead →
        </Link>
      </div>
    </Rail>
  );
}
