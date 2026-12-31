"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * The narrow panel beside a page's main part. It follows the page as it scrolls, so there is no empty column under it.
 * One taller than the window scrolls to its own end first, which is why its height is measured.
 */
export function SidePanel({ label, className = "", children }: { label: string; className?: string; children: ReactNode }) {
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    const element = panel.current;
    if (!element) return;
    const watch = new ResizeObserver(() => element.style.setProperty("--panel-height", `${element.offsetHeight}px`));
    watch.observe(element);
    return () => watch.disconnect();
  }, []);
  return (
    <aside ref={panel} aria-label={label} className={`split-side split-follow ${className}`}>
      {children}
    </aside>
  );
}
