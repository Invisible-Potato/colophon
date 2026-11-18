"use client";

import { useState } from "react";
import { Reading } from "./Reading";
import { Start } from "./Start";

export function OcrWorkspace() {
  const [showingSample, setShowingSample] = useState(false);
  return showingSample ? (
    <Reading onBack={() => setShowingSample(false)} />
  ) : (
    <Start onSample={() => setShowingSample(true)} />
  );
}
