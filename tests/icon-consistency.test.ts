import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

/**
 * Icons are drawn, never typed.
 *
 * The rule exists because the glyph version was a real defect: `◧` and `⌕` fell
 * back to whatever the system font provided and rendered at a different weight and
 * optical size than the label beside them, `▾` sat off the baseline, and two of
 * them are missing from some CJK fonts entirely - which turns the control into a
 * blank box on exactly the machines this app targets.
 *
 * A comment may name a glyph while explaining the history, so comments are
 * stripped before the check.
 */

const COMPONENTS = fs
  .readdirSync(path.resolve(__dirname, "../src/renderer/src"))
  .filter((f) => f.endsWith(".tsx") && f !== "Icons.tsx");

/** Icons that must never appear as literal text in a component. */
const GLYPHS = ["◧", "◨", "⌕", "▸", "▾", "✓", "✕", "◌", "≡", "✎", "－", "▲", "↗", "↘"];

function code(src: string): string {
  return (
    src
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "")
      // A <kbd> is a keycap: it names a physical key, so the character IS the
      // content. "Enter" spelled out is what it must not be.
      .replace(/<kbd>[^<]*<\/kbd>/g, "")
  );
}

describe("icon consistency", () => {
  it("no component renders a glyph as an icon", () => {
    const offenders: string[] = [];
    for (const file of COMPONENTS) {
      const src = code(
        fs.readFileSync(path.resolve(__dirname, "../src/renderer/src", file), "utf8"),
      );
      for (const glyph of GLYPHS) {
        if (src.includes(glyph)) offenders.push(`${file}: ${glyph}`);
      }
    }
    expect(offenders, offenders.join(", ")).toEqual([]);
  });

  it("the icon module is the only place that draws them", () => {
    const icons = fs.readFileSync(
      path.resolve(__dirname, "../src/renderer/src/Icons.tsx"),
      "utf8",
    );
    // One grid, one stroke weight, currentColor — otherwise the set drifts.
    expect(icons).toContain('viewBox: "0 0 24 24"');
    expect(icons).toContain("strokeWidth: 1.8");
    expect(icons).toContain('stroke: "currentColor"');
  });

  it("a keycap keeps its character", () => {
    // The one place a glyph is correct: <kbd>↑</kbd> names a key. The exemption is
    // narrow on purpose - it strips kbd contents, not arrows everywhere.
    const src = code('<kbd>↑</kbd> 选择');
    expect(src.includes("↑")).toBe(false);
  });

  it("a spinner is a gap-toothed ring, not a full circle", () => {
    // A complete circle reads as done.
    const icons = fs.readFileSync(
      path.resolve(__dirname, "../src/renderer/src/Icons.tsx"),
      "utf8",
    );
    expect(icons).toMatch(/strokeDasharray="13 9"/);
  });

  it("spin is disabled under reduced motion", () => {
    const css = fs.readFileSync(
      path.resolve(__dirname, "../src/renderer/src/layout.css"),
      "utf8",
    );
    expect(css).toMatch(/prefers-reduced-motion[\s\S]*icon-spin[\s\S]*animation: none/);
  });
});