import type { StatusKind } from "./status";

// Sample figures from the design board. The harness has not run, and the Accuracy
// page says so above them. Replace this file with results.json in phase 8.
export const sampleHeadline = { accuracy: "78.4%", interval: "±6.1" };

export const sampleRunFacts = [
  { label: "last run", value: "none yet" },
  { label: "next run", value: "Mon 03:00 UTC" },
  { label: "questions", value: "51" },
  { label: "datasets", value: "3" },
  { label: "model", value: "set at build" },
  { label: "commit", value: "—" },
];

export const sampleSecondary = [
  { figure: "98%", label: "Wrote SQL that runs", note: "Before any repair" },
  { figure: "71%", label: "Repairs that worked", note: "Of queries that failed first" },
  { figure: "75%", label: "Refused when it should", note: "On questions the data cannot answer" },
  { figure: "2.1 s", label: "Typical time to answer", note: "4.3 s for the slowest 5%" },
];

export const sampleByType = [
  { label: "Lookup", percent: 100, count: "8/8" },
  { label: "Aggregate", percent: 92, count: "11/12" },
  { label: "Over time", percent: 86, count: "6/7" },
  { label: "Multi-step", percent: 67, count: "6/9" },
  { label: "Two tables", percent: 60, count: "3/5" },
  { label: "Messy data", percent: 50, count: "2/4" },
  { label: "Ambiguous", percent: 67, count: "2/3" },
  { label: "Unanswerable", percent: 67, count: "2/3" },
];

export const samplePromises = [
  "No value from your rows appears in what the Analyst sends",
  "No page claims more privacy than the app delivers",
  "Hostile queries and share links are refused",
];

export type SampleConfig = {
  change: string;
  setting: string;
  accuracy: string;
  delta: string;
  range: string;
};

export const sampleConfigs: readonly SampleConfig[] = [
  { change: "Starting point", setting: "Column names only, no repair", accuracy: "62.7%", delta: "—", range: "—" },
  { change: "Column types", setting: "Names and types", accuracy: "68.6%", delta: "+5.9", range: "+0.4 to +11.4" },
  { change: "Column meanings", setting: "Confirmed by the user", accuracy: "74.5%", delta: "+11.8", range: "+4.1 to +19.5" },
  { change: "Self-repair", setting: "Up to 2 tries", accuracy: "78.4%", delta: "+15.7", range: "+7.2 to +24.2" },
  { change: "Cleaning first", setting: "Fixes applied before asking", accuracy: "—", delta: "—", range: "not run yet" },
];

export type SampleQuestion = {
  id: string;
  status: Extract<StatusKind, "good" | "critical">;
  question: string;
  note: string;
  type: string;
};

export const sampleQuestions: readonly SampleQuestion[] = [
  { id: "wfp-003", status: "good", question: "What was the average rice price in 2024?", note: "", type: "Lookup" },
  { id: "wfp-008", status: "good", question: "Which district had the steepest price rise?", note: "Failed on the first try, repaired itself, then passed.", type: "Multi-step" },
  { id: "wfp-009", status: "critical", question: "Which markets closed during 2023?", note: 'Read "closed" as a missing price. The data has no closure column, so it should have refused.', type: "Unanswerable" },
  { id: "wfp-014", status: "critical", question: "Price per person by province", note: "Joined the two tables on the right key but kept 36 unmatched rows in the total.", type: "Two tables" },
  { id: "hlt-021", status: "good", question: "Who misses appointments most?", note: "Asked which grouping was meant before answering.", type: "Ambiguous" },
  { id: "dng-006", status: "critical", question: "Cases per week in the worst year", note: "Dates in two formats. A third of them were read as blank before cleaning.", type: "Messy data" },
];
