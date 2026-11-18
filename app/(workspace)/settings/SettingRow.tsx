import type { ReactNode } from "react";
import { smallText } from "@/components/Screen/parts";

export function SettingRow({
  title,
  description,
  children,
}: {
  title: string;
  description: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-16 border-t border-rule py-16">
      <div className="min-w-0 flex-[1_1_var(--sidebar-width)]">
        <h3 className="type-body-compact font-medium">{title}</h3>
        <p className={`mt-4 max-w-measure-prose ${smallText}`}>{description}</p>
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}
