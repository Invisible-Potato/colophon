import Link from "next/link";
import type { ReactNode } from "react";
import { LoadedPanel, Preload } from "@/components/Screen/SampleState";
import { analysisNav, toolsNav, type NavItem } from "@/lib/nav";
import { SkipLink } from "@/components/ui/SkipLink";
import { FlowSteps, SidebarLink, SidebarMenu, ThemeToggle } from "./WorkspaceNav";

function NavGroup({ id, title, items }: { id: string; title: string; items: readonly NavItem[] }) {
  return (
    <div className="flex flex-col gap-4">
      <p id={id} className="type-label px-16 pb-8 text-ink-muted gutter:px-24">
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
      <SkipLink />
      {/* Beside the page it stays put while the page scrolls. Its own scrolling is for a window too short to hold it. */}
      <aside className="[overflow-anchor:none] flex w-full shrink-0 flex-col gap-12 border-b border-rule bg-surface py-12 gutter:sticky gutter:top-0 gutter:h-dvh gutter:w-sidebar-width gutter:gap-24 gutter:overflow-y-auto gutter:border-r gutter:border-b-0 gutter:py-24 gutter:short:gap-12 gutter:short:py-12">
        <SidebarMenu>
          <nav aria-label="Sections" className="flex flex-col gap-24 gutter:short:gap-12">
            <NavGroup id="nav-analysis" title="Analysis" items={analysisNav} />
            <NavGroup id="nav-tools" title="Tools" items={toolsNav} />
          </nav>
          <LoadedPanel />
        </SidebarMenu>
        {/* What is sent stays in view in a narrow window too, whether or not the menu is open. */}
        <div className="mt-auto flex flex-col gap-12 border-t border-rule pt-12">
          <p className="type-label px-16 font-normal text-ink-muted gutter:px-24">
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
        <main id="main" tabIndex={-1} className="flex-1 p-16 outline-none gutter:p-32">
          <Preload />
          {children}
        </main>
      </div>
    </div>
  );
}
