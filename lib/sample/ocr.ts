// Example content from the design board. The OCR page labels it as a sample scan.
export const ocrColumns = [
  { label: "Date", numeric: false },
  { label: "Item", numeric: false },
  { label: "Qty", numeric: true },
  { label: "Unit price", numeric: true },
  { label: "Amount", numeric: true },
];

export const ocrRows = [
  ["04/07/2025", "Rice, regular", "40", "62.40", "2,496.00"],
  ["04/07/2025", "Onion, red", "12", "98.00", "1,176.00"],
  ["11/07/2025", "Rice, regular", "40", "60.80", "2,432.00"],
  ["11/07/2025", "Cooking oil", "24", "71.50", "1,716.00"],
  ["02/08/2025", "Rice, regular", "60", "64.50", "3,870.00"],
  ["02/08/2025", "Eggs, medium", "30", "8.20", "246.00"],
];

export type OcrDoubt = {
  id: string;
  row: number;
  column: number;
  why: string;
  crop: string;
  confidence: number;
  readings: readonly { value: string; confidence: string }[];
};

export const ocrDoubts: readonly OcrDoubt[] = [
  {
    id: "1-1",
    row: 1,
    column: 1,
    why: "The ink is faint on this line. Both readings are real words, so neither can be ruled out by shape alone.",
    crop: "Onion, red",
    confidence: 64,
    readings: [
      { value: "Onion, red", confidence: "64%" },
      { value: "Onion, reg", confidence: "27%" },
      { value: "Union, red", confidence: "6%" },
    ],
  },
  {
    id: "3-3",
    row: 3,
    column: 3,
    why: "The scan is creased here. A lowercase l and the digit 1 are the same shape in this typeface, so 7l.50 could be 71.50 or 7.50. The amount column agrees with 71.50.",
    crop: "7l.50",
    confidence: 61,
    readings: [
      { value: "71.50", confidence: "61%" },
      { value: "7.50", confidence: "22%" },
      { value: "74.50", confidence: "9%" },
    ],
  },
  {
    id: "5-2",
    row: 5,
    column: 2,
    why: "A capital O and a zero are hard to separate at this resolution. 3O is not a number, so it was read as 30. The amount divides evenly by 8.20, which supports it.",
    crop: "3O",
    confidence: 58,
    readings: [
      { value: "30", confidence: "58%" },
      { value: "36", confidence: "19%" },
      { value: "3.0", confidence: "11%" },
    ],
  },
];

export const ocrFacts = [
  { label: "Engine", value: "tesseract.js" },
  { label: "Language", value: "English" },
  { label: "Where it runs", value: "this device" },
  { label: "Bytes uploaded", value: "0" },
];

export const scanHeaders = [
  { text: "DATE", x: 36 },
  { text: "ITEM", x: 96 },
  { text: "QTY", x: 170 },
  { text: "PRICE", x: 198 },
  { text: "AMOUNT", x: 236 },
];

export const scanLines = [
  ["04/07/25", "Rice, reg.", "40", "62.40", "2,496.00"],
  ["04/07/25", "Onion, red", "12", "98.00", "1,176.00"],
  ["11/07/25", "Rice, reg.", "40", "60.80", "2,432.00"],
  ["11/07/25", "Cooking oil", "24", "7l.50", "1,716.00"],
  ["02/08/25", "Rice, reg.", "60", "64.50", "3,870.00"],
  ["02/08/25", "Eggs, med.", "3O", "8.20", "246.00"],
];
