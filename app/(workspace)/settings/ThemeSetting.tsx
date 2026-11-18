"use client";

import { useSyncExternalStore } from "react";
import { Segmented } from "@/components/ui/Segmented";
import {
  getThemePreference,
  setThemePreference,
  subscribeToThemePreference,
  type ThemePreference,
} from "@/lib/theme";

const options: readonly { value: ThemePreference; label: string }[] = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "System" },
];

export function ThemeSetting() {
  const preference = useSyncExternalStore(
    subscribeToThemePreference,
    getThemePreference,
    () => "system" as const,
  );

  return (
    <Segmented label="Theme" options={options} value={preference} onChange={setThemePreference} />
  );
}
