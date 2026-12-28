// Next puts inline scripts of its own in every prebuilt page, and they differ per build and per page. This lists the
// hash of each one inside the page, so the browser runs those and refuses any other inline script. The rest of the
// policy is a header: lib/security-headers.ts.
//
// `npm run build` runs this file after `next build`. On a host with a build hook of its own, such as Vercel, that is
// too late, because the hook has taken the pages by then. There scripts/build-adapter.mjs locks them first.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const META = /<meta http-equiv="Content-Security-Policy"[^>]*>/g;
const START = /<head>(?:<meta charSet="utf-8"\/>)?/;

/** Locks every prebuilt page of a build, wherever Next put it, or stops the build. */
export function lockPages(distDir) {
  const root = path.join(distDir, "server");
  const files = readdirSync(root, { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith(".html"));
  if (files.length === 0) throw new Error("No prebuilt pages found, so no page was locked.");

  for (const file of files) {
    const target = path.join(root, file);
    const html = readFileSync(target, "utf8").replace(META, "");
    const start = html.match(START);
    if (!start) throw new Error(`${file} has no <head>, so its scripts cannot be locked.`);
    if (/<script\b/.test(html.slice(0, start.index))) throw new Error(`${file} runs a script before its <head>.`);

    const hashes = new Set();
    for (const [, attributes, code] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
      if (!/\ssrc=/.test(attributes)) hashes.add(`'sha256-${createHash("sha256").update(code, "utf8").digest("base64")}'`);
    }
    const policy = ["script-src 'self' 'wasm-unsafe-eval'", ...hashes].join(" ");
    const end = start.index + start[0].length;
    writeFileSync(target, `${html.slice(0, end)}<meta http-equiv="Content-Security-Policy" content="${policy}"/>${html.slice(end)}`);
  }
  console.log(`Locked the inline scripts of ${files.length} pages`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  if (process.env.NEXT_ADAPTER_PATH) console.log("The pages were locked before the host's build hook took them.");
  else lockPages(path.join(process.cwd(), ".next"));
}
