// Shared by the scripts that draw the site's pictures: colours from app/tokens.css, letters from the fonts Next built.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

/** The light theme's value, which is the first one in the file. */
export function token(name) {
  const value = readFileSync("app/tokens.css", "utf8").match(new RegExp(`--${name}: ([^;]+);`))?.[1];
  if (!value) throw new Error(`app/tokens.css has no --${name}`);
  return value;
}

/** The basic Latin part of a font, which is the one whose range starts at U+0000, as base64. */
export function builtFont(family) {
  const root = path.resolve(".next/static");
  const wanted = new RegExp(`font-family:${family};[^}]*?url\\(([^)]+)\\)[^}]*?unicode-range:U\\+\\?\\?`);
  for (const file of readdirSync(root, { recursive: true }).map(String).filter((name) => name.endsWith(".css"))) {
    const url = readFileSync(path.join(root, file), "utf8").match(wanted)?.[1];
    if (url) return readFileSync(path.resolve(root, path.dirname(file), url)).toString("base64");
  }
  throw new Error(`Run npm run build first: ${family} was not found in .next/static`);
}
