import Link from "next/link";
import { ButtonLink } from "@/components/ui/Button";

export const siteContainer = "mx-auto w-full max-w-screen-width px-16 gutter:px-48";

const headerLink = "type-nav inline-flex items-center pointer-coarse:min-h-target-min";

export function SiteHeader({ current }: { current?: "accuracy" }) {
  return (
    <header className="border-b border-rule">
      <div className={`${siteContainer} flex flex-wrap items-center justify-between gap-x-32 gap-y-8 py-16`}>
        <Link href="/" className="type-display-answer font-medium text-ink hover:text-ink">
          Colophon
        </Link>
        <nav aria-label="Main" className="flex flex-wrap items-center gap-x-24 gap-y-8">
          <Link href="/#how" className={headerLink}>
            How it works
          </Link>
          <Link
            href="/accuracy"
            aria-current={current === "accuracy" ? "page" : undefined}
            className={
              current === "accuracy"
                ? `${headerLink} border-b-2 border-accent font-semibold text-ink hover:text-ink`
                : headerLink
            }
          >
            How often is this right?
          </Link>
          {/* Not prefetched, so the sign-in animation code never loads with Landing. */}
          <Link href="/signin" prefetch={false} className={headerLink}>
            Sign in
          </Link>
          <ButtonLink href="/analyst">Open the workspace</ButtonLink>
        </nav>
      </div>
    </header>
  );
}
