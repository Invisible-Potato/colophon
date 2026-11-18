"use client";

import { useState } from "react";
import { ImportFlow } from "./ImportFlow";
import { Start } from "./Start";

export function SourcesWorkspace() {
  const [settingUp, setSettingUp] = useState(false);
  return settingUp ? (
    <ImportFlow onBack={() => setSettingUp(false)} />
  ) : (
    <Start onSetUp={() => setSettingUp(true)} />
  );
}
