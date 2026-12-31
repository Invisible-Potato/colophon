// Draws the picture other sites show beside a link to Colophon, and the words that describe it.
// Run it by hand, after a build, when a new run is published or the design changes:
//   node scripts/share-picture.mjs
// The score comes from public/results.json, the colours from app/tokens.css and the letters from the built fonts.
import { chromium } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import { PICTURE_HEADLINE, sharePictureText } from "../lib/share-picture.ts";
import { builtFont, token } from "./drawing.mjs";

// The size the large preview is made for. Chats show it at about a third of this, so everything is drawn big.
const [width, height] = [1200, 630];
// The cut of the headline font made for about the size it is seen at. The larger cut's thin strokes vanish in a chat.
const optical = 36;
const results = JSON.parse(readFileSync("public/results.json", "utf8"));
const { score, range, alt } = sharePictureText(results);

// A right answer is a filled square with a tick, a wrong one an outline with a cross: never colour alone.
const mark = (right) => `<svg viewBox="0 0 32 32" fill="none" stroke-width="4" stroke-linecap="square">
  ${right
    ? `<rect width="32" height="32" rx="4" fill="${token("good")}"/><path d="M9 17l5 5 9-11" stroke="${token("surface")}"/>`
    : `<rect x="1.5" y="1.5" width="29" height="29" rx="3" stroke="${token("critical")}" stroke-width="3"/><path d="M11 11l10 10M21 11L11 21" stroke="${token("critical")}"/>`}
</svg>`;
const { n, passed } = results.accuracy;
const marks = Array.from({ length: n }, (_, i) => mark(i < passed)).join("");

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width, height } });
  await page.setContent(`<style>
    @font-face { font-family: Display; font-weight: 100 900; src: url(data:font/woff2;base64,${builtFont("Fraunces")}) }
    @font-face { font-family: Ui; font-weight: 100 900; src: url(data:font/woff2;base64,${builtFont("Archivo")}) }
    body { box-sizing: border-box; height: ${height}px; margin: 0; padding: 56px 72px 60px; display: flex; flex-direction: column;
      background: ${token("bg")}; color: ${token("ink")}; font: 500 35px/1.2 Ui }
    .name { font: 500 44px/1 Display }
    .headline { margin: auto 0; font: 500 122px/1 Display; font-variation-settings: "opsz" ${optical}; letter-spacing: -0.025em }
    .muted { color: ${token("ink-muted")} }
    .marks { display: flex; gap: 8px } .marks svg { flex: 1; min-width: 0 }
    .score { display: flex; justify-content: space-between; margin-top: 24px }
  </style>
  <div class="name">Colophon</div>
  <div class="headline">${PICTURE_HEADLINE[0]}<br><span class="muted">${PICTURE_HEADLINE[1]}</span></div>
  <div class="marks">${marks}</div>
  <div class="score"><span>${score}</span><span class="muted">${range}</span></div>`);
  await page.evaluate(async () => {
    await document.fonts.ready;
    if ([...document.fonts].some((font) => font.status !== "loaded")) throw new Error("A font did not load");
    if (document.documentElement.scrollHeight > innerHeight || document.documentElement.scrollWidth > innerWidth) throw new Error("The words do not fit");
  });
  writeFileSync("app/opengraph-image.png", await page.screenshot());
  writeFileSync("app/opengraph-image.alt.txt", alt); // no line break at the end, or it lands in the page
  console.log(`Wrote app/opengraph-image.png and its description:\n${alt}`);
} finally {
  await browser.close();
}
