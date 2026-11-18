import type { StatusKind } from "../status";

// Example content from the design board. The page says no connection is made.
export const importStages = {
  connect: {
    label: "Connect",
    title: "Connect to a database",
    note: "Read-only credentials, typed here and held for this import only",
  },
  choose: {
    label: "Choose a table",
    title: "Choose what to bring",
    note: "Tables this user can read, from the catalogue. No data has moved yet",
  },
  imported: {
    label: "Imported",
    title: "Imported",
    note: "The relay is closed. Everything from here runs on this device",
  },
} as const;

export type ImportStage = keyof typeof importStages;

export const exampleConnections = [
  { kind: "PG", name: "agri_prices", host: "analytics.db.internal:5432", active: true },
  { kind: "MY", name: "market_survey", host: "survey.example.org:3306", active: false },
];

export const relayAdvice: readonly { status: StatusKind; text: string }[] = [
  { status: "good", text: "Make a read-only user for this. The import refuses to run as a user that can write." },
  { status: "good", text: "Bring the table you need, not the database. A row limit is applied by default." },
  { status: "critical", text: "Do not point this at a database holding personal records. It is a demo relay, not a data processor." },
];

export const exampleConnectionFields = [
  { label: "Kind", value: "postgres" },
  { label: "Host", value: "analytics.db.internal" },
  { label: "Port", value: "5432" },
  { label: "Database", value: "agri_prices" },
  { label: "User", value: "colophon_readonly" },
  { label: "Password", value: "••••••••••••" },
];

export type ExampleTable = { name: string; rows: string; size: string };

export const exampleTables: readonly ExampleTable[] = [
  { name: "prices", rows: "1,204,338", size: "86 MB" },
  { name: "markets", rows: "312", size: "48 kB" },
  { name: "commodities", rows: "94", size: "12 kB" },
  { name: "regions", rows: "17", size: "4 kB" },
];

export const exampleReceipt: readonly { label: string; value: string; tone: "ink" | "serious" | "good" }[] = [
  { label: "Rows brought in", value: "500,000 of 1,204,338", tone: "ink" },
  { label: "Through our server", value: "42.6 MB, once", tone: "serious" },
  { label: "Held on our server now", value: "nothing", tone: "good" },
  { label: "Credentials stored", value: "none, password discarded", tone: "good" },
  { label: "Connection open", value: "closed after 6.1 s", tone: "good" },
  { label: "Queries from here on", value: "this device only", tone: "good" },
];
