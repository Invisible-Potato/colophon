import type { CSSProperties } from "react";
import { motion } from "@/lib/tokens";

export type Bar = { label: string; value: string; percent: number };

export function BarList({ bars }: { bars: readonly Bar[] }) {
  return (
    <ul className="flex flex-col gap-8">
      {bars.map((bar, index) => {
        const style = {
          "--reveal-delay": `${index * motion["motion-stagger"]}ms`,
          width: `${bar.percent}%`,
        } as CSSProperties;
        return (
          <li
            key={bar.label}
            className="grid grid-cols-[var(--space-96)_minmax(0,1fr)_var(--space-48)] items-center gap-12"
          >
            <span className="type-label font-normal">{bar.label}</span>
            <span aria-hidden="true" className="block">
              <span style={style} className="grow-bar block h-12 bg-chart-primary" />
            </span>
            <span className="type-mono-figure text-right tabular-nums">{bar.value}</span>
          </li>
        );
      })}
    </ul>
  );
}
