import { faintText } from "@/components/Screen/parts";
import { ButtonLink } from "@/components/ui/Button";
import { NavIcon } from "@/components/WorkspaceFrame/icons";

export function Empty() {
  return (
    <div className="reveal flex flex-col items-center gap-16 py-96 text-center">
      <div className="flex size-64 items-center justify-center rounded-lg border border-rule bg-surface text-accent shadow-card">
        <NavIcon name="analyst" size={28} />
      </div>
      <h1 className="type-display-title mt-8">Nothing to ask yet.</h1>
      <p className="max-w-measure-prose text-ink-muted">
        The Analyst answers questions about a dataset. Load one of your own or try a public one, then
        come back here.
      </p>
      <span className="mt-8">
        <ButtonLink href="/dataset" size="lg">
          Go to Dataset
        </ButtonLink>
      </span>
      <p className={faintText}>
        Your earlier questions are still saved. They reappear when the dataset they belong to is loaded.
      </p>
    </div>
  );
}
