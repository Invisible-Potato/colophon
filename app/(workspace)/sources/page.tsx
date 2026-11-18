import type { Metadata } from "next";
import { SourcesWorkspace } from "./SourcesWorkspace";

export const metadata: Metadata = { title: "Data Sources" };

export default function Page() {
  return <SourcesWorkspace />;
}
