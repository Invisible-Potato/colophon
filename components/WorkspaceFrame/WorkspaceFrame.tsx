import Link from "next/link";
import type { ReactNode } from "react";
import { LoadedPanel, Preload, SampleNotice } from "@/components/Screen/SampleState";
import { analysisNav, settingsNav, toolsNav, type NavItem } from "@/lib/nav";
import { FlowSteps, SidebarLink, ThemeToggle } from "./WorkspaceNav";

function NavGroup({ id, title, items }: { id: string; title: string; items: readonly NavItem[] }) {
  return (
    <div className="flex flex-col gap-4">
      <p id={id} className="type-label px-24 pb-8 text-ink-muted">
        {title}
      </p>
      <ul aria-labelledby={id} className="flex flex-col gap-4">
        {items.map((item) => (
          <li key={item.href} className="flex flex-col">
            <SidebarLink item={item} />
          </li>
        ))}
      </ul>
    </div>
  );
}

export function WorkspaceFrame({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col gutter:flex-row">
      <aside className="flex w-full shrink-0 flex-col gap-24 border-b border-rule bg-surface py-24 gutter:w-sidebar-width gutter:border-r gutter:border-b-0">
        <Link href="/" className="type-display-answer px-24 font-medium text-ink hover:text-ink">
          Colophon
        </Link>
        <nav aria-label="Sections" className="flex flex-col gap-24">
          <NavGroup id="nav-analysis" title="Analysis" items={analysisNav} />
          <NavGroup id="nav-tools" title="Tools" items={toolsNav} />
        </nav>
        <LoadedPanel />
        <div className="mt-auto flex flex-col gap-12 border-t border-rule pt-12">
          <nav aria-label="Account" className="flex flex-col">
            <SidebarLink item={settingsNav} />
          </nav>
          <p className="type-label px-24 font-normal text-ink-muted">
            Files you open are read on this device. The Analyst sends your question and column names
            when you ask.
          </p>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center justify-between gap-16 border-b border-rule px-16 py-12 gutter:px-32">
          <FlowSteps />
          <div className="flex flex-wrap items-center gap-16">
            <Link href="/accuracy" className="type-nav">
              How often is this right?
            </Link>
            <ThemeToggle />
          </div>
        </header>
        <main className="flex-1 p-16 gutter:p-32">
          <Preload />
          <SampleNotice />
          {children}
        </main>
      </div>
    </div>
  );
}
