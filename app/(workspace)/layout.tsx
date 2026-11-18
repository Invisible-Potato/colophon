import type { ReactNode } from "react";
import { WorkspaceFrame } from "@/components/WorkspaceFrame/WorkspaceFrame";

export default function WorkspaceLayout({ children }: { children: ReactNode }) {
  return <WorkspaceFrame>{children}</WorkspaceFrame>;
}
