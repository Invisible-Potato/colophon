"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment, useId, useRef, useState, type ReactNode } from "react";
import { LoadedName } from "@/components/Screen/SampleState";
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

/**
 * The product name and the navigation. Beside the page the navigation is always shown. In a narrow window, where it
 * would fill the first screen, it waits behind a button, and opening it moves the page down rather than covering it.
 */
export function SidebarMenu({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  // Kept as the page it was opened on, so arriving anywhere else finds it closed.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === pathname;

  const close = () => {
    setOpenOn(null);
    // Closing hides whatever had the focus. Where the button is not shown, this does nothing.
    button.current?.focus();
  };
  const closeOnEscape = (event: { key: string }) => {
    if (open && event.key === "Escape") close();
  };

  return (
    <>
      <div className="flex items-center justify-between gap-16 px-16 gutter:px-24">
        <div className="min-w-0">
          <Link href="/" className="type-display-answer font-medium text-ink hover:text-ink">
            Colophon
          </Link>
          <LoadedName />
        </div>
        <div className="shrink-0 gutter:hidden">
          <Button ref={button} aria-expanded={open} aria-controls={id} onClick={() => setOpenOn(open ? null : pathname)} onKeyDown={closeOnEscape}>
            Menu
          </Button>
        </div>
      </div>
      <div
        id={id}
        onClick={(event) => {
          if (open && (event.target as Element).closest("a")) close();
        }}
        onKeyDown={closeOnEscape}
        className={`${open ? "flex" : "hidden"} flex-col gap-24 pt-12 gutter:flex gutter:pt-0 gutter:short:gap-12`}
      >
        {children}
      </div>
    </>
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
