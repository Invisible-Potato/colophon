import type { ThemeId } from "./tokens";

export const THEME_STORAGE_KEY = "colophon-theme";

export type ThemePreference = ThemeId | "system";

export function parseThemePreference(value: string | null | undefined): ThemePreference {
  return value === "light" || value === "dark" ? value : "system";
}

export function resolveTheme(preference: ThemePreference, systemPrefersDark: boolean): ThemeId {
  if (preference !== "system") return preference;
  return systemPrefersDark ? "dark" : "light";
}

// Runs in <head> before first paint, so a page never flashes the wrong theme.
// It also follows the system setting and other tabs while no choice overrides them.
export const themeBootstrapScript = `(function(){var k=${JSON.stringify(THEME_STORAGE_KEY)},r=document.documentElement,m=window.matchMedia("(prefers-color-scheme: dark)");function a(){var v=null;try{v=localStorage.getItem(k)}catch(e){}r.setAttribute("data-theme",v==="light"||v==="dark"?v:m.matches?"dark":"light")}a();m.addEventListener("change",a);window.addEventListener("storage",function(e){if(e.key===k)a()})})()`;

const THEME_CHANGE_EVENT = "colophon-theme-change";

export function getThemePreference(): ThemePreference {
  try {
    return parseThemePreference(localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return "system";
  }
}

export function subscribeToThemePreference(onChange: () => void) {
  window.addEventListener(THEME_CHANGE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(THEME_CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function setThemePreference(preference: ThemePreference) {
  try {
    if (preference === "system") localStorage.removeItem(THEME_STORAGE_KEY);
    else localStorage.setItem(THEME_STORAGE_KEY, preference);
  } catch {
    // Storage can be blocked. The choice still applies to this page.
  }
  const systemPrefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  document.documentElement.setAttribute("data-theme", resolveTheme(preference, systemPrefersDark));
  window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
}

export function toggleTheme() {
  const current = document.documentElement.getAttribute("data-theme");
  setThemePreference(current === "dark" ? "light" : "dark");
}
