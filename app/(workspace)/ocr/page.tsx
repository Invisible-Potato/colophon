import type { Metadata } from "next";
import { OcrWorkspace } from "./OcrWorkspace";

export const metadata: Metadata = { title: "OCR Center" };

export default function Page() {
  return <OcrWorkspace />;
}
