"use client";

import { useState } from "react";
import { smallText } from "@/components/Screen/parts";
import { Button } from "@/components/ui/Button";
import { quoted } from "@/lib/agent/names";
import type { AgentRun } from "@/lib/agent/run";
import { answerToMarkdown, markdownName } from "@/lib/markdown";
import { linkFor } from "@/lib/share";

function save(text: string, name: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/markdown;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/** Two ways to take an answer with you: a link that computes it again, or a file that holds it as it is. */
export function ShareControls({ run }: { run: AgentRun }) {
  const [message, setMessage] = useState("");
  /** Shown to copy by hand when the browser will not let the page write to the clipboard. */
  const [link, setLink] = useState("");

  async function copyLink() {
    const made = await linkFor(run);
    if (!made.ok) {
      setLink("");
      setMessage(made.reason);
      return;
    }
    const url = `${window.location.origin}/analyst${made.fragment}`;
    const needsFile = run.analysis?.datasetOrigin !== "bundled" || run.tablesUsed.some((table) => table !== run.table);
    const holds =
      "It holds the question, the plan, the SQL, and the names of the file and its fixes. It holds no rows, and not the answer itself: that is computed again when the link is opened" +
      (needsFile ? ", so whoever opens it needs the same file." : ".") +
      (run.picked.length > 0 ? ` The SQL includes ${quoted(run.picked.map(({ name }) => name), "and")}, which you chose from your data.` : "");
    try {
      await navigator.clipboard.writeText(url);
      setLink("");
      setMessage(`Link copied. ${holds}`);
    } catch {
      setLink(url);
      setMessage(`Copy the link below. ${holds}`);
    }
  }

  function saveMarkdown() {
    const text = answerToMarkdown(run);
    if (!text) return;
    save(text, markdownName(run.question));
    setLink("");
    setMessage("Saved as Markdown. The file holds the answer, its rows and every receipt, so share it as you would the data.");
  }

  return (
    <div className="flex flex-col gap-8 border-b border-rule px-16 py-8 gutter:px-24">
      <div className="flex flex-wrap items-center gap-8">
        <Button size="sm" onClick={() => void copyLink()}>
          Copy link
        </Button>
        <Button size="sm" onClick={saveMarkdown}>
          Save as Markdown
        </Button>
      </div>
      <p role="status" className={`max-w-measure-prose ${smallText}`}>
        {message}
      </p>
      {link && (
        <input
          readOnly
          aria-label="Link to this answer"
          value={link}
          onFocus={(event) => event.target.select()}
          className="type-mono-code min-h-target-min w-full rounded-sm border border-rule-strong bg-surface-sunk px-12 text-ink"
        />
      )}
    </div>
  );
}
