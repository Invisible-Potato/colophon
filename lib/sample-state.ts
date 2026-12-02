// Whether the visitor keeps the bundled dataset (CLAUDE.md §10, decision 3). It is opened on a first visit
// (lib/bundled.ts); removing it is remembered here, so the empty boards show until they load one again.
const STORAGE_KEY = "colophon-sample-dataset";
const CHANGE_EVENT = "colophon-sample-change";

let unsavedChoice: boolean | null = null;

export function isSampleLoaded() {
  if (unsavedChoice !== null) return unsavedChoice;
  try {
    return localStorage.getItem(STORAGE_KEY) !== "removed";
  } catch {
    return true;
  }
}

export function subscribeToSample(onChange: () => void) {
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function setSampleLoaded(loaded: boolean) {
  try {
    if (loaded) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, "removed");
    unsavedChoice = null;
  } catch {
    unsavedChoice = loaded;
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}
