"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment } from "react";
import { Button } from "@/components/ui/Button";
import { analysisNav, isCurrentRoute, type NavItem } from "@/lib/nav";
import { toggleTheme } from "@/lib/theme";
import { NavIcon } from "./icons";

export function SidebarLink({ item }: { item: NavItem }) {
  const current = isCurrentRoute(usePathname(), item.href);
  return (
    <Link
      href={item.href}
      aria-current={current ? "page" : undefined}
      className={`type-nav mx-8 flex items-center gap-12 rounded-md px-12 py-8 text-ink pointer-coarse:min-h-target-min hover:text-ink ${
        current ? "bg-accent-wash" : "font-normal hover:bg-accent-wash-soft"
      }`}
    >
      <NavIcon name={item.icon} className={current ? "text-accent" : "text-ink-muted"} />
      {item.label}
    </Link>
  );
}

export function FlowSteps() {
  const pathname = usePathname();
  return (
    <ol aria-label="Analysis flow" className="type-nav flex flex-wrap items-center gap-8">
      {analysisNav.map((item, index) => {
        const current = isCurrentRoute(pathname, item.href);
        return (
          <Fragment key={item.href}>
            {index > 0 && <li aria-hidden="true" className="h-px w-24 bg-rule-strong" />}
            <li
              aria-current={current ? "step" : undefined}
              className={current ? "text-accent" : "text-ink-muted"}
            >
              {item.label}
            </li>
          </Fragment>
        );
      })}
    </ol>
  );
}

export function ThemeToggle() {
  return (
    <Button onClick={toggleTheme}>
      <span className="sr-only">Switch to </span>
      <span className="dark:hidden">Dark</span>
      <span className="hidden dark:inline">Light</span>
      <span className="sr-only"> theme</span>
    </Button>
  );
}
