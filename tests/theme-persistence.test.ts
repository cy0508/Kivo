import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { THEME_IDS, PALETTES } from "../src/core/themes";

/**
 * Where the theme lives.
 *
 * The palette must be applied before first paint, which means an inline script
 * in index.html reads it synchronously. That is only possible from localStorage
 * — settings.json would need an async IPC round-trip and would reintroduce the
 * flash of the default palette on every launch.
 *
 * These assertions exist because the theme was briefly also stored in
 * settings.json, where nothing read it: two sources of truth for one value, and
 * the dead one looked authoritative.
 */

const ROOT = path.resolve(__dirname, "..");
const settings = fs.readFileSync(path.join(ROOT, "src/core/settings.ts"), "utf8");
const indexHtml = fs.readFileSync(path.join(ROOT, "src/renderer/index.html"), "utf8");
const themes = fs.readFileSync(path.join(ROOT, "src/core/themes.ts"), "utf8");

describe("theme persistence", () => {
  it("settings does not carry a theme field", () => {
    expect(settings).not.toMatch(/theme\?:/);
  });

  it("index.html applies the stored theme before paint", () => {
    // An inline script, not a module import: modules are deferred.
    expect(indexHtml).toMatch(/<script>/);
    expect(indexHtml).toMatch(/localStorage/);
    expect(indexHtml).toMatch(/dataset\.theme|setAttribute\(\s*["']data-theme/);
  });

  it("uses the light palette by default while retaining explicit saved choices", () => {
    const hook = fs.readFileSync(
      path.resolve(__dirname, "../src/renderer/src/useTheme.ts"),
      "utf8",
    );
    expect(indexHtml).toMatch(/var pref = "light"/);
    expect(hook).toMatch(/isThemeId\(raw\) \? raw : "light"/);
    expect(hook).toMatch(/catch\s*\{\s*return "light"/);
  });

  it("the storage key is the same in both places", () => {
    const fromCore = themes.match(/THEME_STORAGE_KEY\s*=\s*"([^"]+)"/);
    expect(fromCore, "THEME_STORAGE_KEY not found in themes.ts").toBeTruthy();
    expect(indexHtml).toContain(fromCore![1]!);
  });

  it("the inline script knows every palette id", () => {
    // A palette added to themes.ts but not to index.html would flash the default
    // on launch for users of that palette, and the picker would look broken.
    // Read the ids from the module rather than regexing the source: the palettes
    // are built by derive(seed) now, so a source-shape regex finds nothing.
    expect(THEME_IDS.length).toBeGreaterThan(1);
    for (const id of THEME_IDS) {
      expect(indexHtml, `${id} missing from index.html`).toContain(`"${id}"`);
    }
  });

  it("color-scheme follows the palette, not the OS", () => {
    // color-scheme drives native widgets: scrollbars, <select> popups, form
    // controls, the text caret. Leaving it at the system value meant a light
    // palette got a dark scrollbar - the page and its own chrome disagreed about
    // which scheme they were in. Caught by reading colorScheme back after
    // switching to 'rose' and finding "dark".
    const hook = fs.readFileSync(
      path.resolve(__dirname, "../src/renderer/src/useTheme.ts"),
      "utf8",
    );
    expect(hook).toMatch(/style\.colorScheme = PALETTES\[resolved\]\.scheme/);
    expect(hook).not.toMatch(/style\.colorScheme = prefersDark/);
  });

  it("the inline script's scheme map matches the palettes", () => {
    // color-scheme drives native widgets. If a dark palette is missing from the
    // DARK list, the app gets a white scrollbar and a white <select> popup.
    for (const id of THEME_IDS) {
      const isDark = PALETTES[id].scheme === "dark";
      const darkList = indexHtml.match(/var DARK = \[([^\]]*)\]/);
      expect(darkList, "DARK list missing").not.toBeNull();
      const listed = darkList![1]!.includes(`"${id}"`);
      expect(listed, `${id} scheme mismatch in index.html`).toBe(isDark);
    }
  });
});
