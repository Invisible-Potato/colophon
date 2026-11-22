import { existsSync, readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { EMPTY_SCREENS, SCREENS, STANDALONE } from "./routes";

const removeSample = (page: Page) =>
  page.addInitScript(() => localStorage.setItem("colophon-sample-dataset", "removed"));

const click = (page: Page, role: "button" | "tab", name: string) =>
  page.getByRole(role, { name, exact: true }).click();

const SAMPLE_PASSWORD = "not-a-real-password";
const SAMPLE_PASSPHRASE = "not a real passphrase";

async function fillSignUp(page: Page, overrides: { username?: string; confirmPassword?: string } = {}) {
  await page.getByLabel("Full name").fill("Sample Person");
  await page.getByLabel("Username").fill(overrides.username ?? "sample_person");
  await page.getByLabel("Email").fill("person@example.test");
  await page.getByLabel("Password", { exact: true }).fill(SAMPLE_PASSWORD);
  await page.getByLabel("Confirm password").fill(overrides.confirmPassword ?? SAMPLE_PASSWORD);
}

async function setPassphrase(page: Page) {
  await page.getByLabel("Passphrase", { exact: true }).fill(SAMPLE_PASSPHRASE);
  await page.getByLabel("Confirm passphrase").fill(SAMPLE_PASSPHRASE);
  await page.getByRole("checkbox").check();
  await click(page, "button", "Set passphrase");
}

type View = { name: string; path: string; empty?: boolean; open?: (page: Page) => Promise<void> };

const VIEWS: readonly View[] = [
  ...SCREENS.map((screen) => ({ name: screen.href, path: screen.href })),
  ...STANDALONE.map((screen) => ({ name: screen.href, path: screen.href })),
  ...EMPTY_SCREENS.map((screen) => ({ name: `${screen.href} empty`, path: screen.href, empty: true })),
  { name: "analyst SQL", path: "/analyst", open: (page) => click(page, "tab", "SQL") },
  { name: "analyst rows", path: "/analyst", open: (page) => click(page, "tab", "Rows 412") },
  { name: "analyst sent", path: "/analyst", open: (page) => click(page, "tab", "Sent 1.4 kB") },
  { name: "analyst checks", path: "/analyst", open: (page) => click(page, "tab", "Checks 4✓ 1⚠") },
  { name: "reports method", path: "/reports", open: (page) => click(page, "button", "How this was worked out The queries, for checking") },
  { name: "sql blocked", path: "/sql", open: (page) => click(page, "button", "One the guard blocks") },
  { name: "sql failed", path: "/sql", open: (page) => click(page, "button", "One with a mistake") },
  { name: "ocr sample", path: "/ocr", open: (page) => click(page, "button", "Delivery receipt") },
  { name: "sources connect", path: "/sources", open: (page) => click(page, "button", "Set up a connection") },
  {
    name: "sources choose",
    path: "/sources",
    open: async (page) => {
      await click(page, "button", "Set up a connection");
      await click(page, "button", "Choose a table");
    },
  },
  {
    name: "sources imported",
    path: "/sources",
    open: async (page) => {
      await click(page, "button", "Set up a connection");
      await click(page, "button", "Imported");
    },
  },
  { name: "settings signed in", path: "/settings", open: (page) => click(page, "button", "Preview signed-in page") },
  { name: "create account", path: "/signin", open: (page) => click(page, "tab", "Create account") },
  {
    name: "create account errors",
    path: "/signin",
    open: async (page) => {
      await click(page, "tab", "Create account");
      await click(page, "button", "Continue");
    },
  },
  {
    name: "create account passphrase",
    path: "/signin",
    open: async (page) => {
      await click(page, "tab", "Create account");
      await fillSignUp(page);
      await click(page, "button", "Continue");
      await expect(page.getByRole("heading", { name: "Protect your synced work." })).toBeVisible();
    },
  },
  {
    name: "create account passphrase errors",
    path: "/signin",
    open: async (page) => {
      await click(page, "tab", "Create account");
      await fillSignUp(page);
      await click(page, "button", "Continue");
      await click(page, "button", "Set passphrase");
      await expect(page.getByText("Confirm that you understand this", { exact: false })).toBeVisible();
    },
  },
  {
    name: "create account review",
    path: "/signin",
    open: async (page) => {
      await click(page, "tab", "Create account");
      await fillSignUp(page);
      await click(page, "button", "Continue");
      await setPassphrase(page);
      await expect(page.getByRole("heading", { name: "Check your details." })).toBeVisible();
    },
  },
];

async function show(page: Page, view: View) {
  if (view.empty) await removeSample(page);
  await page.goto(view.path);
  await view.open?.(page);
}

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(`${colorScheme} theme`, () => {
    test.use({ colorScheme, reducedMotion: "reduce" });

    for (const view of VIEWS) {
      test(`${view.name} passes axe`, async ({ page }) => {
        await show(page, view);
        const results = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
          .analyze();
        expect(results.violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);
      });
    }
  });
}

test.describe("phone", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true, reducedMotion: "reduce" });

  for (const view of VIEWS) {
    test(`${view.name} fits without sideways scrolling`, async ({ page }) => {
      await show(page, view);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    });
  }
});

for (const screen of SCREENS) {
  test(`${screen.href} shows its board content`, async ({ page }) => {
    await page.goto(screen.href);
    await expect(page.getByRole("heading", { level: 1, name: screen.heading })).toBeAttached();
    await expect(page.getByRole("main").getByText(screen.content).first()).toBeVisible();
  });
}

for (const screen of EMPTY_SCREENS) {
  test(`${screen.href} shows its empty board`, async ({ page }) => {
    await removeSample(page);
    await page.goto(screen.href);
    await expect(page.getByRole("heading", { level: 1, name: screen.heading })).toBeVisible();
    await expect(page.getByRole("main").getByText(screen.content).first()).toBeVisible();
    await expect(page.getByText("Nothing loaded yet")).toBeVisible();
  });
}

for (const screen of STANDALONE) {
  test(`${screen.href} shows its board content`, async ({ page }) => {
    await page.goto(screen.href);
    await expect(page).toHaveTitle(`${screen.title} · Colophon`);
    await expect(page.getByText(screen.content).first()).toBeVisible();
  });
}

test("the sample is preloaded, labelled, removable and restorable", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page.getByText("Sample data.")).toBeVisible();
  await expect(page.getByRole("complementary").getByText("wfp_food_prices.parquet")).toBeVisible();
  await click(page, "button", "Remove dataset");
  await expect(page.getByRole("heading", { name: "No data yet." })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "No data yet." })).toBeVisible();
  await page.goto("/dataset");
  await page.getByRole("button", { name: "Load this one" }).first().click();
  await expect(page.getByRole("heading", { name: "Fix what would make answers wrong." })).toBeVisible();
  await expect(page.getByText("Sample data.")).toBeVisible();
});

test("Dataset start matches its board", async ({ page }) => {
  await removeSample(page);
  await page.goto("/dataset");
  for (const text of ["YOURS", "OURS", "Or try a public dataset", "Appointment no-shows", "Dengue cases by region"]) {
    await expect(page.getByText(text, { exact: true })).toBeVisible();
  }
  await expect(page.getByText("up to [SIZE LIMIT] and [ROW LIMIT]")).toBeVisible();
  await expect(page.getByRole("button", { name: "Load this one" })).toHaveCount(3);
  await page.getByRole("button", { name: "Load this one" }).nth(1).click();
  await expect(page.getByText("Not connected yet. This arrives with the data engine.")).toBeVisible();
});

test("Dataset fixes and meanings respond", async ({ page }) => {
  await page.goto("/dataset");
  await expect(page.getByText("3 of 4 fixed")).toBeVisible();
  await click(page, "button", "Merge to KG");
  await expect(page.getByText("4 of 4 fixed")).toBeVisible();
  await page.getByRole("button", { name: "Undo", exact: true }).first().click();
  await expect(page.getByText("3 of 4 fixed")).toBeVisible();
  await click(page, "button", "Undo all");
  await expect(page.getByText("0 of 4 fixed")).toBeVisible();
  await page.getByRole("button", { name: "Confirm cm_name" }).click();
  await expect(page.getByText("7 of 8 confirmed")).toBeVisible();
  await expect(page.getByText("1 column is still unconfirmed", { exact: false })).toBeVisible();
});

test("an answer keeps its failure beside its repair and opens its receipts", async ({ page }) => {
  await page.goto("/analyst");
  const steps = page.getByRole("list", { name: "Agent steps" });
  await expect(steps.getByText('Binder Error: no column named "region_name"')).toBeVisible();
  await expect(steps.getByText(/failed SQL sent back/)).toBeVisible();
  await page.getByRole("button", { name: /34%, show the rows/ }).click();
  await expect(page.getByRole("tab", { name: "Rows 412" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("table", { name: "Rows behind the answer" })).toBeVisible();
  await click(page, "tab", "Sent 1.4 kB");
  await expect(page.getByText('"rows_included": 0', { exact: false })).toBeVisible();
  await expect(page.getByText("Add your own key to change that.", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Does rainfall explain the spike?" }).click();
  await expect(page.getByLabel("Ask the data a question.")).toHaveValue("Does rainfall explain the spike?");
});

test("Reports builds the page from its parts", async ({ page }) => {
  await page.goto("/reports");
  const part = page.getByRole("button", { name: /^Summary/ });
  await expect(page.getByRole("heading", { name: "SUMMARY" })).toBeVisible();
  await part.click();
  await expect(part).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByRole("heading", { name: "SUMMARY" })).toHaveCount(0);
  await click(page, "button", "Markdown");
  await expect(page.getByText("rice-prices-2025.md")).toBeVisible();
});

test("a pivot cell opens its rows and the figures follow the aggregate", async ({ page }) => {
  await page.goto("/pivot");
  await expect(page.getByRole("heading", { name: "Nueva Ecija × Q3 2025" })).toBeVisible();
  await page.getByRole("button", { name: "Tarlac, Q1 2025: ₱46.90" }).click();
  await expect(page.getByRole("heading", { name: "Tarlac × Q1 2025" })).toBeVisible();
  await click(page, "button", "Count");
  await expect(page.getByRole("button", { name: "Tarlac, Q1 2025: 742" })).toBeVisible();
  await expect(page.getByText("First 4 of 742 rows behind this cell")).toBeVisible();
});

test("SQL Lab shows all three outcomes with real error text", async ({ page }) => {
  await page.goto("/sql");
  await expect(page.getByText("5 rows returned")).toBeVisible();
  await click(page, "button", "One the guard blocks");
  await expect(page.getByText("GuardError: statement type DELETE is not allowed")).toBeVisible();
  await click(page, "button", "One with a mistake");
  await expect(page.getByText('Binder Error: no column named "region_name"')).toBeVisible();
  await click(page, "button", "Use district");
  await expect(page.getByText("5 rows returned")).toBeVisible();
});

test("OCR marks doubt and lets the reader resolve it", async ({ page }) => {
  await page.goto("/ocr");
  await click(page, "button", "Delivery receipt");
  await expect(page.getByText("Sample scan", { exact: false })).toBeVisible();
  await expect(page.getByText("3 cells are marked.", { exact: false })).toBeVisible();
  await click(page, "button", "7.50 · 22%");
  await expect(page.getByRole("button", { name: "Unit price, row 4: 7.50, uncertain" })).toBeVisible();
  await click(page, "button", "Keep this reading");
  await expect(page.getByText("2 cells are marked.", { exact: false })).toBeVisible();
  await click(page, "button", "Accept all readings");
  await expect(page.getByText("Every marked cell has been checked.")).toBeVisible();
  await click(page, "button", "Back to start");
  await expect(page.getByRole("heading", { name: "Drop a scan, photo or PDF page" })).toBeVisible();
});

test("the relay walk-through requires acknowledgement and sends nothing", async ({ page }) => {
  const posts: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST") posts.push(request.url());
  });
  await page.goto("/sources");
  await click(page, "button", "Set up a connection");
  await expect(page.getByText("Example walk-through.")).toBeVisible();
  const connect = page.getByRole("button", { name: "Connect and list tables" });
  await expect(connect).toHaveAttribute("aria-disabled", "true");
  await page.getByRole("checkbox").check();
  await connect.click();
  await expect(page.getByRole("heading", { name: "Choose what to bring" })).toBeVisible();
  await click(page, "button", "Import prices");
  await expect(page.getByText("Held on our server now")).toBeVisible();
  expect(posts).toEqual([]);
});

test("Settings changes the real theme", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/settings");
  const group = page.getByRole("group", { name: "Theme" });
  await expect(group.getByRole("button", { name: "System" })).toHaveAttribute("aria-pressed", "true");
  await group.getByRole("button", { name: "Dark" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await expect(group.getByRole("button", { name: "Dark" })).toHaveAttribute("aria-pressed", "true");
  await group.getByRole("button", { name: "System" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
});

test("Settings previews the signed-in page as an example", async ({ page }) => {
  await page.goto("/settings");
  await expect(page.getByText("0 of 25 used", { exact: false })).toBeVisible();
  await click(page, "button", "Preview signed-in page");
  await expect(page.getByText("Example account.")).toBeVisible();
  const table = page.getByRole("table", { name: "Where your data goes" });
  await expect(table.getByRole("row", { name: /A database import/ })).toContainText("Yes");
  await expect(table.getByRole("row", { name: /Analyses and pins/ })).toContainText("encrypted in this browser first");
  await expect(page.getByText("Passphrase set", { exact: true })).toBeVisible();
  await expect(page.getByRole("main")).not.toContainText("Not encrypted");
});

test("Accuracy renders the published run, or names the missing one", async ({ page }) => {
  await page.goto("/accuracy");
  const heading = page.getByRole("heading", { level: 1 });
  if (!existsSync("public/results.json")) {
    await expect(page.getByText("No run published yet.")).toBeVisible();
    await expect(heading).toHaveText("Not measured yet.");
    await expect(page.getByRole("main")).not.toContainText("%");
    return;
  }
  const results = JSON.parse(readFileSync("public/results.json", "utf8")) as {
    accuracy: { point: number };
    gold: { key: string; pass: boolean }[];
  };
  await expect(heading).toContainText(`${Math.round(results.accuracy.point * 1000) / 10}%`);
  const failures = results.gold.filter((row) => !row.pass);
  await page.getByRole("button", { name: /^Failures only/ }).click();
  await expect(page.locator("section[aria-labelledby='questions-heading'] li")).toHaveCount(failures.length);
});

test("Sign in switches tabs and sends nothing", async ({ page }) => {
  const posts: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST") posts.push(request.url());
  });
  await page.goto("/signin");
  const google = await page.getByRole("button", { name: "Continue with Google" }).boundingBox();
  const submit = await page.getByRole("button", { name: "Sign in", exact: true }).boundingBox();
  expect(google!.width).toBe(submit!.width);
  await page.getByRole("tab", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Start your notebook." })).toBeVisible();
  await fillSignUp(page);
  await click(page, "button", "Continue");
  await setPassphrase(page);
  await click(page, "button", "Create account");
  await expect(page.getByText("nothing was created or sent", { exact: false })).toBeVisible();
  expect(posts).toEqual([]);
});

test("the passphrase step explains the risk and validates its fields", async ({ page }) => {
  await page.goto("/signin");
  await page.getByRole("tab", { name: "Create account" }).click();
  await fillSignUp(page);
  await click(page, "button", "Continue");
  await expect(page.getByRole("heading", { name: "Protect your synced work." })).toBeFocused();
  await expect(page.getByText("my synced work cannot be recovered by anyone", { exact: false })).toBeVisible();
  await page.getByLabel("Passphrase", { exact: true }).fill(SAMPLE_PASSPHRASE);
  await page.getByLabel("Confirm passphrase").fill("something else entirely");
  await click(page, "button", "Set passphrase");
  await expect(page.getByText("The two passphrases do not match.")).toBeVisible();
  await expect(page.getByRole("checkbox")).toHaveAccessibleDescription(/Confirm that you understand/);
  await expect(page.getByRole("heading", { name: "Check your details." })).toHaveCount(0);
});

test("skipping the passphrase leaves sync off rather than unencrypted", async ({ page }) => {
  await page.goto("/signin");
  await page.getByRole("tab", { name: "Create account" }).click();
  await fillSignUp(page);
  await click(page, "button", "Continue");
  await click(page, "button", "Skip and keep sync off");
  await expect(page.getByRole("heading", { name: "Check your details." })).toBeVisible();
  await expect(page.getByRole("main")).toContainText("Off until you set a passphrase");
});

test("Create account explains each problem and moves focus to the first", async ({ page }) => {
  await page.goto("/signin");
  await page.getByRole("tab", { name: "Create account" }).click();
  await click(page, "button", "Continue");
  await expect(page.getByLabel("Full name")).toBeFocused();
  await expect(page.getByLabel("Full name")).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByLabel("Full name")).toHaveAccessibleDescription(/Enter your full name/);
  await expect(page.getByLabel("Username")).toHaveAccessibleDescription(/3 to 30 letters/);
  await fillSignUp(page, { confirmPassword: "a-different-password" });
  await click(page, "button", "Continue");
  await expect(page.getByText("The two passwords do not match.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Check your details." })).toHaveCount(0);
});

test("the account form animates each change", async ({ page }) => {
  const animating = () =>
    page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").length);
  await page.goto("/signin");
  await expect(page.getByRole("heading", { name: "Welcome back." })).toBeVisible();
  await expect.poll(animating).toBe(0);

  const indicatorBefore = await page.getByTestId("tab-indicator").boundingBox();
  await page.getByRole("tab", { name: "Create account" }).click();
  await expect.poll(animating, { intervals: [10, 20, 40] }).toBeGreaterThan(0);
  await expect(page.getByRole("heading", { name: "Start your notebook." })).toHaveCSS("opacity", "1");
  await expect
    .poll(async () => (await page.getByTestId("tab-indicator").boundingBox())!.x)
    .toBeGreaterThan(indicatorBefore!.x);
  await expect.poll(animating).toBe(0);

  await click(page, "button", "Continue");
  await expect.poll(animating, { intervals: [10, 20, 40] }).toBeGreaterThan(0);
  await expect(page.getByText("Enter your full name.")).toBeVisible();
  await expect.poll(animating).toBe(0);

  await fillSignUp(page);
  await click(page, "button", "Continue");
  await expect.poll(animating, { intervals: [10, 20, 40] }).toBeGreaterThan(0);
  await expect(page.getByRole("heading", { name: "Protect your synced work." })).toBeFocused();
});

test("the account form does not animate under reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/signin");
  await page.getByRole("tab", { name: "Create account" }).click();
  const heading = page.getByRole("heading", { name: "Start your notebook." });
  await expect(heading).toBeVisible();
  await expect(heading).toHaveCSS("opacity", "1");
  expect(await page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").length)).toBe(0);
});

test("the sign-in page keeps the animation engine out of other pages", async ({ page }) => {
  const scripts: string[] = [];
  page.on("response", async (response) => {
    if (response.url().endsWith(".js")) scripts.push(await response.text().catch(() => ""));
  });
  await page.goto("/", { waitUntil: "networkidle" });
  expect(scripts.some((text) => text.includes("account-tab-indicator"))).toBe(false);
});

test("Create account reviews details without showing the password", async ({ page }) => {
  await page.goto("/signin");
  await page.getByRole("tab", { name: "Create account" }).click();
  await fillSignUp(page, { username: "Sample_Person" });
  await click(page, "button", "Continue");
  await setPassphrase(page);
  await expect(page.getByRole("heading", { name: "Check your details." })).toBeVisible();
  const details = page.getByRole("main");
  await expect(details).toContainText("Sample Person");
  await expect(details).toContainText("sample_person");
  await expect(details).toContainText("person@example.test");
  await expect(details).not.toContainText(SAMPLE_PASSWORD);
  await expect(details).not.toContainText(SAMPLE_PASSPHRASE);
  await expect(details).toContainText("Encrypted with your passphrase");
  await click(page, "button", "Edit details");
  await expect(page.getByLabel("Username")).toHaveValue("sample_person");
  await expect(page.getByLabel("Password", { exact: true })).toHaveValue("");
});
