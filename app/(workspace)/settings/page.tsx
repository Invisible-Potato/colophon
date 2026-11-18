import type { Metadata } from "next";
import { SettingsWorkspace } from "./SettingsWorkspace";

export const metadata: Metadata = { title: "Settings" };

export default function Page() {
  return <SettingsWorkspace />;
}
