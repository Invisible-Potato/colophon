// Measures the workspace in Chrome on an Android phone connected by USB: what a stranger waits for on the live
// site, and what a file of a given size costs. The desktop version is limits.spec.ts (BUILD.md §16).
//
//   node e2e/perf/phone.mjs visit [address]     two visits to the live site; the first asks the model one question
//   node e2e/perf/phone.mjs files csv:10k ...   opens files made by make-files.py, from a local production server
//
// It drives a tab of its own over Chrome's debugging port. It never lists or reads the phone's other tabs, changes
// no setting, and removes its files, its port forwards and what it stored in the browser when it ends.

import { execFile } from "node:child_process";
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const ADB = process.env.ADB ?? "adb";
const PACKAGE = process.env.PHONE_BROWSER ?? "com.android.chrome";
const DEBUG_PORT = 9333;
const APP_PORT = 3200;
const FOLDER = path.join(process.cwd(), ".e2e-cache", "perf");
const OUT = path.join(process.cwd(), "e2e", "perf", "phone-results.json");
// Apps may read this folder, so the page can be handed a file without giving it access to the phone's storage.
const ON_PHONE = "/data/local/tmp/colophon-perf";
const LOAD_TIMEOUT_MS = 4 * 60_000;
const REPEATS = 3;

// The same four as limits.spec.ts, so the two tables compare.
const QUERIES = [
  (t) => `SELECT count(*) AS n FROM ${t}`,
  (t) => `SELECT commodity, count(*) AS n, round(avg(price), 2) AS mean FROM ${t} GROUP BY commodity ORDER BY n DESC`,
  (t) => `SELECT date_trunc('month', date) AS month, round(avg(price), 2) AS mean FROM ${t} WHERE admin1 = 'Region VII' GROUP BY 1 ORDER BY 1`,
  (t) => `SELECT market, commodity, max(price) - min(price) AS spread FROM ${t} GROUP BY 1, 2 ORDER BY spread DESC LIMIT 20`,
];

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const adb = async (...args) => (await run(ADB, args, { maxBuffer: 1 << 24 })).stdout.trim();
const shell = (command) => adb("shell", command);

/** One tab, driven by Chrome's debugging protocol. */
async function openTab() {
  const target = await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/new?about:blank`, { method: "PUT" })).json();
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((open, fail) => {
    socket.onopen = open;
    socket.onerror = () => fail(new Error("The browser refused the debugging connection."));
  });
  const waiting = new Map();
  const tab = { crashed: false };
  let next = 0;
  const lost = () => {
    tab.crashed = true;
    for (const { fail } of waiting.values()) fail(new Error("tab crashed"));
    waiting.clear();
  };
  socket.onmessage = ({ data }) => {
    const { id, result, error, method } = JSON.parse(data);
    if (method === "Inspector.targetCrashed") return lost();
    const call = waiting.get(id);
    if (!call) return;
    waiting.delete(id);
    if (error) call.fail(new Error(error.message));
    else call.done(result);
  };
  socket.onclose = lost;
  tab.send = (method, params = {}) =>
    new Promise((done, fail) => {
      if (tab.crashed) return fail(new Error("tab crashed"));
      next += 1;
      waiting.set(next, { done, fail });
      socket.send(JSON.stringify({ id: next, method, params }));
    });
  /** Runs a function in the page and returns what it returns. */
  tab.page = async (fn, ...args) => {
    const { result, exceptionDetails } = await tab.send("Runtime.evaluate", {
      expression: `(${fn})(...${JSON.stringify(args)})`,
      awaitPromise: true,
      returnByValue: true,
    });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  tab.until = async (what, timeout, fn, ...args) => {
    console.log(`  waiting for ${what}`);
    const end = Date.now() + timeout;
    let last = "";
    for (;;) {
      const value = await tab.page(fn, ...args).catch((error) => {
        // Usually the page is between two documents, which passes.
        if (tab.crashed) throw error;
        last = `: ${error.message.split("\n")[0]}`;
        return null;
      });
      if (value) return value;
      if (Date.now() > end) throw new Error(`waited ${timeout / 1000} s for ${what}${last}`);
      await sleep(200);
    }
  };
  tab.close = async () => {
    socket.onclose = null;
    socket.close();
    await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/close/${target.id}`).catch(() => undefined);
  };
  for (const domain of ["Page", "Runtime", "DOM", "Inspector"]) await tab.send(`${domain}.enable`);
  await tab.send("Page.bringToFront");
  return tab;
}

/** The memory of each of the browser's page processes, in kB, by process id. */
async function pageProcesses() {
  const lines = (await shell("ps -A -o PID,RSS,NAME")).split("\n");
  return new Map(
    lines
      .map((line) => line.trim().split(/\s+/))
      .filter(([, , name]) => name?.startsWith(`${PACKAGE}:sandboxed_process`))
      .map(([pid, rss]) => [pid, Number(rss)]),
  );
}

/** Watches the processes that appear after it starts, once a second, and keeps the most any one of them held. */
async function watchMemory(before) {
  const state = { peakKb: 0, freeKb: Infinity, on: true };
  const loop = (async () => {
    while (state.on) {
      for (const [pid, rss] of await pageProcesses().catch(() => new Map())) {
        if (!before.has(pid)) state.peakKb = Math.max(state.peakKb, rss);
      }
      const free = Number(/MemAvailable:\s+(\d+)/.exec(await shell("cat /proc/meminfo").catch(() => ""))?.[1] ?? Infinity);
      state.freeKb = Math.min(state.freeKb, free);
      await sleep(1000);
    }
  })();
  return async () => {
    state.on = false;
    await loop;
    return { peakMb: Math.round(state.peakKb / 1024), leastFreeMb: Math.round(state.freeKb / 1024) };
  };
}

/** Keeps the screen on without changing the phone's own setting. A page that is not showing runs slowly. */
function keepAwake() {
  const timer = setInterval(() => shell("input keyevent KEYCODE_WAKEUP").catch(() => undefined), 10_000);
  return () => clearInterval(timer);
}

const milliseconds = (text) => {
  const match = /([\d.]+) (ms|s)\b/.exec(text ?? "");
  return match ? Math.round(Number(match[1]) * (match[2] === "s" ? 1000 : 1)) : null;
};
const percentile = (values, p) => [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.ceil((p / 100) * values.length) - 1)];

async function measureFile(format, size) {
  const name = `prices-${size}.${format}`;
  const local = path.join(FOLDER, name);
  if (!existsSync(local)) throw new Error(`${local} is missing. Make it with make-files.py.`);
  const table = name.replace(/\.[^.]+$/, "").replace(/[^a-z0-9]+/g, "_");
  const record = { format, size, fileBytes: statSync(local).size, at: new Date().toISOString() };
  await adb("push", local, `${ON_PHONE}/${name}`);
  await shell(`chmod 644 ${ON_PHONE}/${name}`);

  const before = await pageProcesses();
  const tab = await openTab();
  const stopMemory = await watchMemory(before);
  try {
    // As if the visitor had removed the bundled dataset: nothing loads until a file is chosen.
    await tab.send("Page.addScriptToEvaluateOnNewDocument", { source: `localStorage.setItem("colophon-sample-dataset", "removed")` });
    await tab.send("Page.navigate", { url: `http://localhost:${APP_PORT}/dataset` });
    await tab.until("the Dataset page", 60_000, () => document.readyState === "complete" && Boolean(document.querySelector("input[type=file]")));
    await sleep(3000);
    if (await tab.page(() => document.hidden)) throw new Error("The page is not showing. Unlock the phone and keep Chrome open.");

    await tab.page(() => {
      window.watch = { last: performance.now(), longest: 0 };
      setInterval(() => {
        const now = performance.now();
        window.watch.longest = Math.max(window.watch.longest, now - window.watch.last);
        window.watch.last = now;
      }, 25);
    });
    const { root } = await tab.send("DOM.getDocument");
    const { nodeId } = await tab.send("DOM.querySelector", { nodeId: root.nodeId, selector: "input[type=file]" });
    const startedAt = Date.now();
    await tab.send("DOM.setFileInputFiles", { nodeId, files: [`${ON_PHONE}/${name}`] });
    const loaded = await tab.until("the file to open", LOAD_TIMEOUT_MS, (file) => {
      const heads = [...document.querySelectorAll("main h1, main h2")];
      const ready = heads.find((h) => h.tagName === "H1" && h.textContent.trim() === file);
      if (ready) return { summary: ready.parentElement.querySelector("h1 + p")?.textContent.trim() ?? "" };
      if (heads.some((h) => /could not be read/.test(h.textContent))) return { error: document.querySelector("main pre")?.textContent ?? "no message" };
      return null;
    }, name);
    record.loadWallMs = Date.now() - startedAt;
    if (loaded.error !== undefined) return { ...record, outcome: "could not be read", error: loaded.error, memory: await stopMemory() };

    record.summary = loaded.summary;
    record.loadMs = milliseconds(loaded.summary.split("loaded in")[1]);
    record.loadLongestGapMs = await tab.page(() => {
      const longest = Math.round(window.watch.longest);
      window.watch.longest = 0;
      return longest;
    });
    record.unchecked = await tab.page(() => /Not checked, so defects may remain[^\n]*/.exec(document.querySelector("main").innerText)?.[0] ?? null);

    await tab.page(() => [...document.querySelectorAll("a")].find((a) => a.textContent.trim() === "Open SQL Lab").click());
    await tab.until("SQL Lab", 30_000, () => Boolean(document.querySelector("#sql-editor")));
    record.queries = [];
    for (const query of QUERIES) {
      const engineMs = [];
      let outcome = "";
      for (let i = 0; i < REPEATS; i += 1) {
        const shown = await tab.page(async (sql) => {
          const button = (text) => [...document.querySelectorAll("main button")].find((b) => b.textContent.trim() === text);
          const wait = async (ready) => {
            const end = performance.now() + 60_000;
            while (!ready()) {
              if (performance.now() > end) throw new Error("the query did not finish");
              await new Promise((done) => setTimeout(done, 20));
            }
          };
          const live = () => document.querySelector("main [aria-live=polite]")?.textContent ?? "";
          // Choosing an example clears the previous result, so the next one is this query's.
          button("One with a mistake").click();
          await wait(() => live() === "");
          const editor = document.querySelector("#sql-editor");
          Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(editor, sql);
          editor.dispatchEvent(new Event("input", { bubbles: true }));
          await wait(() => !button("Run").disabled && editor.value === sql);
          button("Run").click();
          await wait(() => live() !== "");
          const figures = document.querySelectorAll("section[aria-label='Query editor'] .type-mono-figure");
          return { live: /^.*? returned/.exec(live())?.[0] ?? live().slice(0, 80), took: figures[figures.length - 1]?.textContent ?? "" };
        }, query(table));
        engineMs.push(milliseconds(shown.took));
        outcome = shown.live;
      }
      record.queries.push({ engineMs, outcome });
    }
    const all = record.queries.flatMap(({ engineMs }) => engineMs).filter((ms) => ms !== null);
    record.queryP50Ms = percentile(all, 50);
    record.queryMaxMs = Math.max(...all);
    record.queryLongestGapMs = await tab.page(() => Math.round(window.watch.longest));
    return { ...record, outcome: "ready", memory: await stopMemory() };
  } catch (error) {
    return { ...record, outcome: tab.crashed ? "tab crashed" : "did not finish", error: error.message, memory: await stopMemory() };
  } finally {
    if (!tab.crashed) await tab.send("Storage.clearDataForOrigin", { origin: `http://localhost:${APP_PORT}`, storageTypes: "all" }).catch(() => undefined);
    await tab.close();
    await shell(`rm -f ${ON_PHONE}/${name}`);
  }
}

/** One visit to the live site as a stranger makes it: the landing page, then the Analyst, then a suggested question. */
async function measureVisit(site, ask) {
  const tab = await openTab();
  const record = { at: new Date().toISOString() };
  try {
    await tab.send("Page.navigate", { url: `${site}/` });
    record.landing = await tab.until("the landing page", 60_000, () => {
      const [entry] = performance.getEntriesByType("navigation");
      const paint = performance.getEntriesByName("first-contentful-paint")[0];
      if (!location.host || !entry?.loadEventEnd || !paint) return null;
      const files = [entry, ...performance.getEntriesByType("resource")];
      return {
        firstPaintMs: Math.round(paint.startTime),
        loadedMs: Math.round(entry.loadEventEnd),
        downloadedKb: Math.round(files.reduce((sum, { transferSize }) => sum + transferSize, 0) / 1024),
      };
    });
    if (await tab.page(() => document.hidden)) throw new Error("The page is not showing. Unlock the phone and keep Chrome open.");

    const opened = Date.now();
    await tab.page(() => [...document.querySelectorAll("a")].find((a) => a.textContent.trim() === "Ask a question").click());
    await tab.until("the food price data", 120_000, () => location.pathname === "/analyst" && /247,458 rows/.test(document.querySelector("aside")?.textContent ?? ""));
    record.dataReadyMs = Date.now() - opened;
    if (!ask) return record;

    record.question = await tab.until("a suggested question", 30_000, () => {
      const starter = [...document.querySelectorAll("main button")].find((b) => /\?$/.test(b.textContent.trim()));
      starter?.click();
      return starter?.textContent.trim();
    });
    const asked = await tab.until("the Ask button", 10_000, () => {
      const ask = [...document.querySelectorAll("main button")].find((b) => b.textContent.trim() === "Ask" && !b.disabled);
      ask?.click();
      return ask && Date.now();
    });
    record.answer = await tab.until("the answer", 120_000, (question) => {
      // The receipts appear once the question is finished, whether or not it was answered.
      const receipts = document.querySelector(`main article[aria-label="${question}"] [role=tablist]`);
      return receipts ? receipts.previousElementSibling.innerText.trim().slice(0, 300) || "(no text)" : null;
    }, record.question);
    record.answerMs = await tab.page((from) => Date.now() - from, asked);
    return record;
  } catch (error) {
    return { ...record, error: error.message };
  } finally {
    await tab.close();
  }
}

async function main() {
  const [mode, ...rest] = process.argv.slice(2);
  if (mode !== "visit" && mode !== "files") throw new Error("Say visit or files.");
  const devices = (await adb("devices")).split("\n").slice(1).filter(Boolean).map((line) => line.split("\t"));
  if (devices.length !== 1) throw new Error(`Connect one phone. ${devices.length} are connected.`);
  if (devices[0][1] !== "device") throw new Error(`The phone is ${devices[0][1]}. Unlock it and tap Allow.`);

  const property = (name) => shell(`getprop ${name}`);
  const phone = {
    model: `${await property("ro.product.manufacturer")} ${await property("ro.product.model")}`,
    chip: (await property("ro.soc.model")) || (await property("ro.board.platform")),
    android: await property("ro.build.version.release"),
    memoryGb: Number((Number(/MemTotal:\s+(\d+)/.exec(await shell("cat /proc/meminfo"))[1]) / 1024 ** 2).toFixed(1)),
    browser: `${PACKAGE} ${/versionName=(\S+)/.exec(await shell(`dumpsys package ${PACKAGE}`))?.[1] ?? "not installed"}`,
  };
  console.log(phone);

  await adb("forward", `tcp:${DEBUG_PORT}`, "localabstract:chrome_devtools_remote");
  await adb("reverse", `tcp:${APP_PORT}`, `tcp:${APP_PORT}`);
  await shell(`mkdir -p ${ON_PHONE} && chmod 755 ${ON_PHONE}`);
  await shell("input keyevent KEYCODE_WAKEUP");
  await shell(`monkey -p ${PACKAGE} -c android.intent.category.LAUNCHER 1`);
  await sleep(2500);
  const sleepAgain = keepAwake();
  const all = existsSync(OUT) ? JSON.parse(readFileSync(OUT, "utf8")) : {};
  all.phone = phone;
  const save = () => writeFileSync(OUT, `${JSON.stringify(all, null, 2)}\n`);
  try {
    if (mode === "visit") {
      const site = rest[0] ?? "https://colophon-nine.vercel.app";
      all.visits = [];
      for (const ask of [true, false]) {
        all.visits.push(await measureVisit(site, ask));
        console.log(JSON.stringify(all.visits.at(-1)));
        save();
      }
    } else {
      all.files ??= {};
      for (const entry of rest) {
        all.files[entry] = await measureFile(...entry.split(":"));
        console.log(JSON.stringify(all.files[entry]));
        save();
      }
    }
  } finally {
    sleepAgain();
    await shell(`rm -rf ${ON_PHONE}`).catch(() => undefined);
    await adb("forward", "--remove", `tcp:${DEBUG_PORT}`).catch(() => undefined);
    await adb("reverse", "--remove", `tcp:${APP_PORT}`).catch(() => undefined);
  }
}

await main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
