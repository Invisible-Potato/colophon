"use client";

import { useState } from "react";
import { SignedIn } from "./SignedIn";
import { SignedOut } from "./SignedOut";

export function SettingsWorkspace() {
  const [previewing, setPreviewing] = useState(false);
  return previewing ? (
    <SignedIn onBack={() => setPreviewing(false)} />
  ) : (
    <SignedOut onPreview={() => setPreviewing(true)} />
  );
}
