/**
 * Passes a query or a question from one page to another, in memory. Not in the URL: a draft can
 * hold values from the data, and a URL reaches the server, history and logs.
 */
export type Draft = { target: "sql"; text: string; run: boolean } | { target: "question"; text: string };

let draft: Draft | null = null;

export function setDraft(next: Draft) {
  draft = next;
}

/** Reads the waiting draft for this page without using it up, for a component's first state. */
export function peekDraft<T extends Draft["target"]>(target: T): Extract<Draft, { target: T }> | null {
  return draft && draft.target === target ? (draft as Extract<Draft, { target: T }>) : null;
}

/** Returns the waiting draft for this page, once. */
export function takeDraft<T extends Draft["target"]>(target: T): Extract<Draft, { target: T }> | null {
  const taken = peekDraft(target);
  if (taken) draft = null;
  return taken;
}
