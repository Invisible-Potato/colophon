import { decodeLink, SHARE_PREFIX, type SharedLink } from "./share";

/**
 * The share link this tab was opened with, if any. Kept in memory, so it survives a trip to the Dataset page
 * to open the file it needs. Reading one changes nothing: no file opens, no fix applies, nothing is sent.
 */
export type OpenedLink = { status: "none" } | { status: "invalid" } | { status: "open"; link: SharedLink };

const NONE: OpenedLink = { status: "none" };
let opened: OpenedLink = NONE;
let reading = "";
const listeners = new Set<() => void>();

function publish(next: OpenedLink) {
  opened = next;
  listeners.forEach((listener) => listener());
}

export const getOpenedLink = () => opened;
export const getServerOpenedLink = () => NONE;

async function readAddress() {
  const { hash } = window.location;
  if (!hash.startsWith(SHARE_PREFIX) || hash === reading) return;
  reading = hash;
  const link = await decodeLink(hash);
  if (reading === hash) publish(link ? { status: "open", link } : { status: "invalid" });
}

export function subscribeToOpenedLink(listener: () => void) {
  listeners.add(listener);
  const onChange = () => void readAddress();
  window.addEventListener("hashchange", onChange);
  onChange();
  return () => {
    listeners.delete(listener);
    window.removeEventListener("hashchange", onChange);
  };
}

export function closeLink() {
  reading = "";
  if (window.location.hash.startsWith(SHARE_PREFIX)) {
    window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
  }
  publish(NONE);
}
