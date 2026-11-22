export const SCREENS = [
  { href: "/dataset", label: "Dataset", heading: "Fix what would make answers wrong.", content: "Confirm what each column means." },
  { href: "/analyst", label: "Analyst", heading: "Analyst", content: "Ask the data a question." },
  { href: "/dashboard", label: "Dashboard", heading: "Food prices, Philippines", content: "Built from your data" },
  { href: "/reports", label: "Reports", heading: "Rice prices, Jan–Sep 2025", content: "What goes in" },
  { href: "/pivot", label: "Pivot Tables", heading: "Price by district and quarter", content: "Columns in this file" },
  { href: "/sql", label: "SQL Lab", heading: "Query console", content: "Tables you can query" },
  { href: "/ocr", label: "OCR Center", heading: "Drop a scan, photo or PDF page", content: "Try it on a sample" },
  { href: "/sources", label: "Data Sources", heading: "Data Sources", content: "Connect a database" },
  { href: "/settings", label: "Settings", heading: "Not signed in.", content: "What you can set without an account" },
] as const;

export const EMPTY_SCREENS = [
  { href: "/dataset", heading: "Start with a dataset.", content: "Drop a file here" },
  { href: "/analyst", heading: "Nothing to ask yet.", content: "Go to Dataset" },
  { href: "/dashboard", heading: "No data yet.", content: "A chart over time" },
  { href: "/reports", heading: "No report yet.", content: "Untitled report" },
  { href: "/pivot", heading: "No table to pivot.", content: "Your table appears here" },
  { href: "/sql", heading: "No tables to query.", content: "What this console will and will not run" },
] as const;

export const STANDALONE = [
  { href: "/accuracy", title: "How often is this right?", content: "EXECUTION ACCURACY" },
  { href: "/signin", title: "Sign in", content: "Keep your workings." },
] as const;
