// Draws the site's icon: the wordmark's C on the accent colour. Run it by hand, after a build, when either changes:
//   node scripts/icon.mjs
// The colours come from app/tokens.css and the letter from the font Next built, so neither is typed here.
import { chromium } from "@playwright/test";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

/** The light theme's value, which is the first one in the file. */
function token(name) {
  const value = readFileSync("app/tokens.css", "utf8").match(new RegExp(`--${name}: ([^;]+);`))?.[1];
  if (!value) throw new Error(`app/tokens.css has no --${name}`);
  return value;
}

function displayFont() {
  const root = path.resolve(".next/static");
  for (const file of readdirSync(root, { recursive: true }).map(String).filter((name) => name.endsWith(".css"))) {
    // The basic Latin part of the font is the one whose range starts at U+0000.
    const url = readFileSync(path.join(root, file), "utf8").match(/font-family:Fraunces;[^}]*?url\(([^)]+)\)[^}]*?unicode-range:U\+\?\?/)?.[1];
    if (url) return readFileSync(path.resolve(root, path.dirname(file), url)).toString("base64");
  }
  throw new Error("Run npm run build first: the display font was not found in .next/static");
}

/** One PNG for each { size, corner, letter }: corner and the letter's height are shares of the size. */
async function drawIcons(wanted) {
  // Heavier than the wordmark, in the cut made for small sizes, or its thin strokes vanish in a browser tab.
  const weight = 700;
  const optical = 9;
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.setContent(`<style>
      @font-face { font-family: Display; font-weight: 100 900; src: url(data:font/woff2;base64,${displayFont()}) }
      body { margin: 0; background: transparent }
      text { font: ${weight} 1000px Display; font-variation-settings: "opsz" ${optical} }
    </style><svg></svg>`);
    // The letter's own edges, so it sits in the middle by its shape and not by its line.
    const edges = await page.evaluate(async (weight) => {
      await document.fonts.load(`${weight} 100px Display`, "C");
      if (![...document.fonts].some((font) => font.status === "loaded")) throw new Error("The display font did not load");
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1200">
        <style>${document.querySelector("style").textContent}</style><text x="200" y="1000">C</text></svg>`;
      const image = new Image();
      image.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
      await image.decode();
      const canvas = new OffscreenCanvas(1200, 1200).getContext("2d");
      canvas.drawImage(image, 0, 0);
      const { data } = canvas.getImageData(0, 0, 1200, 1200);
      let [left, top, right, bottom] = [1200, 1200, 0, 0];
      for (let y = 0; y < 1200; y++)
        for (let x = 0; x < 1200; x++)
          if (data[(y * 1200 + x) * 4 + 3] > 127) {
            left = Math.min(left, x); right = Math.max(right, x + 1); top = Math.min(top, y); bottom = Math.max(bottom, y + 1);
          }
      return { left: left - 200, right: right - 200, top: top - 1000, bottom: bottom - 1000 };
    }, weight);

    const drawn = [];
    for (const { size, corner, letter } of wanted) {
      const scale = (size * letter) / (edges.bottom - edges.top);
      const x = size / 2 - (scale * (edges.left + edges.right)) / 2;
      const y = size / 2 - (scale * (edges.top + edges.bottom)) / 2;
      await page.setViewportSize({ width: size, height: size });
      await page.evaluate(({ size, radius, x, y, scale, accent, ink }) => {
        document.querySelector("svg").outerHTML = `<svg width="${size}" height="${size}" style="display:block">
          <rect width="${size}" height="${size}" rx="${radius}" fill="${accent}"/>
          <text transform="translate(${x} ${y}) scale(${scale})" fill="${ink}">C</text></svg>`;
      }, { size, radius: size * corner, x, y, scale, accent: token("accent"), ink: token("surface") });
      drawn.push(await page.screenshot({ omitBackground: true }));
    }
    return drawn;
  } finally {
    await browser.close();
  }
}

/** An .ico is a short index followed by the PNGs themselves. */
function ico(pngs, sizes) {
  const index = Buffer.alloc(6 + 16 * pngs.length);
  index.writeUInt16LE(1, 2);
  index.writeUInt16LE(pngs.length, 4);
  let offset = index.length;
  pngs.forEach((png, i) => {
    const at = 6 + 16 * i;
    index.writeUInt8(sizes[i], at);
    index.writeUInt8(sizes[i], at + 1);
    index.writeUInt16LE(1, at + 4);
    index.writeUInt16LE(32, at + 6);
    index.writeUInt32LE(png.length, at + 8);
    index.writeUInt32LE(offset, at + 12);
    offset += png.length;
  });
  return Buffer.concat([index, ...pngs]);
}

// Phones cut the corners themselves, so theirs is a full square. The letter is larger where there are few pixels.
const tab = [16, 32, 48].map((size) => ({ size, corner: 0.2, letter: size === 16 ? 0.75 : 0.68 }));
const [phone, large, ...small] = await drawIcons([
  { size: 180, corner: 0, letter: 0.58 },
  { size: 512, corner: 0.2, letter: 0.64 },
  ...tab,
]);
writeFileSync("app/apple-icon.png", phone);
writeFileSync("app/icon.png", large);
writeFileSync("app/favicon.ico", ico(small, tab.map(({ size }) => size)));
console.log("Wrote app/favicon.ico, app/icon.png and app/apple-icon.png");
