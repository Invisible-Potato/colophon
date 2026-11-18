import { describe, expect, it } from "vitest";
import { parseThemePreference, resolveTheme, themeBootstrapScript, THEME_STORAGE_KEY } from "./theme";

describe("theme preference", () => {
  it.each([
    ["light", "light"],
    ["dark", "dark"],
    ["system", "system"],
    ["purple", "system"],
    [null, "system"],
    [undefined, "system"],
  ])("reads %s as %s", (stored, expected) => {
    expect(parseThemePreference(stored)).toBe(expected);
  });

  it("follows the system only when nothing was chosen", () => {
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
    expect(resolveTheme("light", true)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");
  });

  it("uses the same storage key in the pre-paint script", () => {
    expect(themeBootstrapScript).toContain(JSON.stringify(THEME_STORAGE_KEY));
  });
});
