import type { Metadata } from "next";
import Link from "next/link";
import { AccountForm } from "./AccountForm";

export const metadata: Metadata = { title: "Sign in" };

export default function Page() {
  return (
    <div className="grid flex-1 gutter:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <div className="flex flex-col justify-between gap-48 bg-accent p-32 text-on-accent shadow-raised gutter:p-48">
        <Link href="/" className="type-display-answer font-medium text-on-accent hover:text-on-accent">
          Colophon
        </Link>
        <div>
          <p className="type-display-title gutter:type-display-hero">Keep your workings.</p>
          <p className="mt-16 max-w-measure-prose">
            Every question, the SQL behind it, and the fixes your data went through, waiting where you
            left them.
          </p>
        </div>
        <div className="type-mono-figure flex flex-col gap-8 border-t border-current pt-16">
          <p>Free · no subscription · no card</p>
          <p>Files you open are read on this device</p>
        </div>
      </div>

      <main className="flex items-center justify-center p-16 gutter:p-48">
        <AccountForm />
      </main>
    </div>
  );
}
