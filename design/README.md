# Design sources

The design is finished. Build from it; don't redesign it.

- **Boards:** https://claude.ai/artifact/QVNVWk92yTYt2AWGKq73M4
- **Design system:** https://claude.ai/artifact/5c2sTrRgwjHSd8z9hB1sES
- **Tokens:** `design/tokens.json`, an exact copy of v3 from the design system. It is the input to `scripts/tokens.ps1`. Replace it only with a newer published version.

The boards use literal colour values. Read them for layout and content, then take every value from the generated tokens.

## Using the tokens

Run `./scripts/tokens.ps1` after changing `design/tokens.json`. It writes `app/tokens.css` and `lib/tokens.ts`, and a test fails if either is out of date. Never edit those two files by hand.

Tailwind's default colours, spacing, radii, shadows, text sizes and breakpoints are removed, so only design values produce classes.

| Token | Class | Note |
|---|---|---|
| `surface`, `ink-muted`, `rule` | `bg-surface`, `text-ink-muted`, `border-rule` | Follow the theme automatically |
| `space-16` | `p-16`, `gap-16` | The number is pixels: `p-16` is 16px |
| `sidebar-width`, `target-min` | `w-sidebar-width`, `min-h-target-min` | Layout sizes |
| `radius-card` | `rounded-card` | |
| `shadow-card` | `shadow-card` | Follows the theme |
| `display-title`, `mono-code` | `type-display-title`, `type-mono-code` | Sets family, size, line height, weight and tracking |
| `breakpoint-gutter` | `gutter:flex` | The only breakpoint, at 768px and up |

Set the theme with `data-theme="light"` or `data-theme="dark"`. Use `lib/tokens.ts` where CSS can't reach, such as Vega specs.

## Shared components

`components/ui` holds `Button`, `ButtonLink`, `Chip`, `StatusPill`, `Table` and `Segmented`. While `npm run dev` is running, `/ui-review` shows every variant in the real frame. Production builds return 404 for that page unless `COLOPHON_UI_REVIEW=1` is set, which only the browser tests do.

## Screens

| Canvas page | Route | Boards |
|---|---|---|
| Landing | `/` | `Landing`, `Landing-Light` |
| Sign in | `/signin` | `SignIn-A` |
| Accuracy | `/accuracy` | `Accuracy` |
| 1 Dataset | `/dataset` | `Data`, `Data-Empty` |
| 2 Analyst | `/analyst` | `Ask`, `Ask-Empty` |
| 3 Dashboard | `/dashboard` | `Dashboard`, `Dashboard-Empty` |
| 4 Reports | `/reports` | `Reports`, `Reports-Empty` |
| Pivot Tables | `/pivot` | `Pivot`, `Pivot-Empty` |
| SQL Lab | `/sql` | `SqlLab`, `SqlLab-Empty` |
| OCR Center | `/ocr` | `Ocr`, `Ocr-Empty` |
| Data Sources | `/sources` | `Sources`, `Sources-Empty` |
| Settings | `/settings` | `Settings`, `Settings-Out` |

Board files are at `project/<Board>.dc.html` in the boards artifact. `Main` is the contents sheet.

## When sources disagree

Use this order: `CLAUDE.md`, then `design/tokens.json`, then the boards, then the design system's written guidance.

The design system's prose predates tokens v3 in several places. Do not follow it on these points:

| Older guidance says | Use instead |
|---|---|
| Blue-black ink accent | Clay accent, from tokens v3 |
| No shadows in the chrome | The `shadow-*` tokens, as the boards use them |
| 2px corners, flush cards | The `radius-*` tokens, as the boards use them |
| Eight chart series | Four slots, `chart-1` to `chart-4`, plus `chart-primary` |
| Circled step numerals | Plain numerals (`CLAUDE.md` rule 8) |
| "Rows stay on your device" wording | The approved claims in `CLAUDE.md` §7 |
| `/evaluation`, Ask, Pinned and Session navigation | The routes in the table above |

The canvas also holds an old v2 token file at `project/ds/analyst/tokens.json`. Do not use it.

**First visit:** a public sample dataset is preloaded (`CLAUDE.md` §10). The empty-state boards are for when a dataset is removed or fails to load.

**Screens today:** the workspace opens on the loaded boards with a labelled sample dataset from `lib/sample/`. "Remove dataset" shows the empty boards. OCR, Data Sources and Settings reach their fuller boards through a labelled sample, walk-through or signed-in preview. Accuracy keeps the board's sample figures under its "Sample figures" notice. All sample figures must be replaced by real results before deployment.

**Create account:** at the owner's request this goes beyond `SignIn-A`. It asks for full name, username, email and a confirmed password, then a sync passphrase, then shows a review step. It sends and stores nothing until accounts exist in phase 10, where username uniqueness must be checked on the server.

**Sync:** the owner chose passphrase encryption. Create account has a passphrase step, sync stays off without one, and the Settings board's unencrypted state is not offered.

**Removed from the boards:** comparisons with the reference product, the invented "17 points" accuracy claim, invented file limits (`[SIZE LIMIT]` and `[ROW LIMIT]` stay as placeholders), specific model names and invented usage counts.

**Privacy wording:** Dataset, OCR, Data Sources and Sign in also use the approved claims in place of "stays on this device" and "nothing leaves this device".

**Landing:** the board's "files stay on your device" and "Rows stay on this device" are replaced by the approved claims, because a database import does pass through the server. Its demo figures are labelled as an example.
