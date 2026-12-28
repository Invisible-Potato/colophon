/** The first thing a keyboard reaches: past the navigation, to the page. Hidden until it has focus. */
export function SkipLink() {
  return (
    <a
      href="#main"
      className="type-button sr-only rounded-sm border border-rule-strong bg-surface px-16 py-8 text-ink focus:not-sr-only focus:absolute focus:top-8 focus:left-8 focus:z-10"
    >
      Skip to the page
    </a>
  );
}
