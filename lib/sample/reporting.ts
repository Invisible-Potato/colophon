// Example content from the design boards. The workspace labels all of it as sample data.
export const sampleKpis = [
  { label: "Average price, Sep 2025", figure: "₱64.60", arrow: "↑", delta: "34% since January" },
  { label: "Districts reporting", figure: "12 of 14", arrow: "·", delta: "2 have under 3 months" },
  { label: "Markets covered", figure: "312", arrow: "↑", delta: "18 more than 2024" },
  { label: "Price records", figure: "86,204", arrow: "·", delta: "in the filtered view" },
];

export const sampleRegions = [
  { label: "Central Luzon", value: "64.6", percent: 100 },
  { label: "Ilocos", value: "60.9", percent: 94 },
  { label: "Calabarzon", value: "58.2", percent: 90 },
  { label: "Bicol", value: "55.1", percent: 85 },
  { label: "W. Visayas", value: "53.0", percent: 82 },
  { label: "Davao", value: "50.4", percent: 78 },
];

export const sampleDistrictRise = [
  { label: "Nueva Ecija", value: "34%", percent: 100 },
  { label: "Pangasinan", value: "27%", percent: 79 },
  { label: "Tarlac", value: "22%", percent: 65 },
  { label: "Bulacan", value: "19%", percent: 56 },
];

export const sampleCommodityRise = [
  { label: "Rice, regular", value: "34%", percent: 100 },
  { label: "Onions, red", value: "28%", percent: 82 },
  { label: "Eggs", value: "16%", percent: 47 },
  { label: "Cooking oil", value: "9%", percent: 26 },
];

export const samplePins = [
  {
    id: "district",
    question: "Which district had the steepest price rise?",
    meta: "pinned 14 Nov · 412 rows",
    bars: sampleDistrictRise,
  },
  {
    id: "commodity",
    question: "Which commodity rose fastest?",
    meta: "pinned 15 Nov · 38 rows",
    bars: sampleCommodityRise,
  },
];

export const sampleReportKpis = [
  { figure: "₱64.60", label: "Average price, Sep 2025" },
  { figure: "+34%", label: "Since January" },
  { figure: "12 of 14", label: "Districts reporting" },
  { figure: "312", label: "Markets covered" },
];

export const sampleReportFixes = [
  { column: "price_dt", what: "412 dates written a second way were read as dates", open: false },
  { column: "all rows", what: "A total row that would have doubled every sum was removed", open: false },
  { column: "price", what: "2,310 prices stored as text were converted to numbers", open: false },
  { column: "unit", what: "KG, kg and Kg are still counted as three units", open: true },
];

export const sampleReportSql = `SELECT district,
       (last_price - first_price) / first_price AS rise
FROM   monthly_mean
WHERE  year = 2025 AND months_reported >= 3
ORDER  BY rise DESC`;

export const reportParts = [
  { id: "summary", name: "Summary", from: "Drafted from your answers", on: true },
  { id: "kpis", name: "Key figures", from: "4 from the Dashboard", on: true },
  { id: "districts", name: "Where prices rose most", from: "Pinned chart · 14 Nov", on: true },
  { id: "commodities", name: "What rose fastest", from: "Pinned chart · 15 Nov", on: true },
  { id: "notes", name: "Data notes", from: "3 fixes made, 1 still open", on: true },
  { id: "method", name: "How this was worked out", from: "The queries, for checking", on: false },
] as const;

export type ReportPartId = (typeof reportParts)[number]["id"];
