import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";

const pages = ["/", "/accuracy", "/dataset", "/analyst", "/dashboard", "/pivot", "/sql"];

test("a link to any page shows its title and Colophon's picture on other sites", async ({ request, baseURL }) => {
  const alt = readFileSync("app/opengraph-image.alt.txt", "utf8");
  for (const path of pages) {
    // What other sites read: the page as it is served, with no script run.
    const html = await (await request.get(path)).text();
    const tag = (name: string) => html.match(new RegExp(`<meta (?:property|name)="${name}" content="([^"]*)"`))?.[1];

    expect(tag("og:title"), path).toContain("Colophon");
    expect(tag("og:description"), path).toBeTruthy();
    expect(tag("og:image:alt"), path).toBe(alt);
    expect(tag("twitter:card"), path).toBe("summary_large_image");
    // Some sites link to og:url instead of the address that was shared, which would drop a shared answer.
    expect(tag("og:url"), path).toBeUndefined();

    const picture = new URL(tag("og:image")!);
    expect(picture.protocol, path).toBe("https:");
    const response = await request.get(new URL(picture.pathname + picture.search, baseURL).href);
    expect(response.status(), path).toBe(200);
    expect(response.headers()["content-type"], path).toBe("image/png");
    expect(Buffer.compare(await response.body(), readFileSync("app/opengraph-image.png")), path).toBe(0);
  }
});
