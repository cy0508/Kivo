import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

/**
 * Stylesheet integrity.
 *
 * layout.css lost whole sections five times during the PI-Web port. Each time the
 * build still succeeded and the tests still passed, because CSS that is missing
 * does not error - it just stops applying. The sidebar went blank, the settings
 * dialog lost its backdrop, and the only signal was a screenshot looking wrong.
 *
 * These assertions are the cheap version of that signal: every section the app
 * depends on must have its rules present, and the braces must balance.
 */

const css = fs.readFileSync(
  path.resolve(__dirname, "../src/renderer/src/layout.css"),
  "utf8",
);

/** Selectors that must exist for a screen to render at all. */
const REQUIRED = [
  // Shell and sidebar
  ".shell",
  ".sidebar",
  ".sidebar-brand",
  ".sidebar-brand-mark",
  ".sidebar-header",
  ".sidebar-cell",
  ".sidebar-foot",
  // Agent-grouped session tree
  ".agent-tree",
  ".agent-group",
  ".agent-chevron",
  ".session-row",
  // Transcript
  ".markdown",
  ".msg-body",
  ".caret",
  // Composer
  ".composer",
  ".composer-field",
  ".composer-controls",
  ".composer-send",
  // Tool rows
  ".tool-icon",
  ".tool-status-icon",
  // Work panel
  ".workpanel",
  ".workpanel-tabs",
  ".workpanel-tab",
  // Settings dialog
  ".settings-dialog-backdrop",
  ".settings-dialog-surface",
  ".settings-section-tabs",
  ".settings-page",
  // Launch screen
  ".launch",
  ".launch-mark",
  ".launch-loader",
];

describe("stylesheet integrity", () => {
  it("keeps every section the app depends on", () => {
    const missing = REQUIRED.filter((sel) => !css.includes(sel + " {"));
    expect(missing, "missing rules for: " + missing.join(", ")).toEqual([]);
  });

  it("has balanced braces", () => {
    // An unbalanced file usually means a section was spliced badly; the browser
    // then drops everything after the break, silently.
    const open = (css.match(/\{/g) ?? []).length;
    const close = (css.match(/\}/g) ?? []).length;
    expect(open).toBe(close);
  });

  it("contains no replacement characters", () => {
    // A write without an explicit encoding turned Chinese comments into mojibake
    // once already; the file is UTF-8 and must stay that way.
    expect(css.includes("\uFFFD")).toBe(false);
  });

  it("uses the generated tokens rather than hardcoded colours", () => {
    // A raw hex in a component rule is a value that will not follow the theme.
    // The palette itself lives in themes.css, which this file must not duplicate.
    const hex = css.match(/#[0-9a-f]{6}\b/gi) ?? [];
    // rgba() shadows are legitimate; a bare hex fill is not.
    expect(hex.length).toBe(0);
  });

  it("keeps the work panel visible as an overlay at narrower desktop widths", () => {
    expect(css).toContain(".shell.panel-open .workpanel {");
    expect(css).not.toContain(".shell.panel-open .workpanel { display: none; }");
  });
});

describe("every stylesheet", () => {
  /**
   * The checks above only cover layout.css, which is one of the files the
   * renderer imports. Component stylesheets are imported the same way and fail
   * the same way.
   *
   * A comment left open is the worst case in this category: it does not drop a
   * brace, so the balance check above still passes, and the build still
   * succeeds. What it does drop is every rule between the unclosed `/*` and the
   * next `*\/`, because the bundler strips comments before anything else.
   *
   * That is not hypothetical. An unclosed comment in ThemeToggle.css swallowed
   * the entire `.theme-toggle` geometry block. The container lost its width and
   * height, the knob lost `--tt-knob`, and both SVG glyphs fell back to their
   * intrinsic size and painted across the title bar at 100px. Nothing in the
   * build output said a word.
   */
  const dir = path.resolve(__dirname, "../src/renderer/src");
  const sheets = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".css"))
    .map((f) => ({ name: f, text: fs.readFileSync(path.join(dir, f), "utf8") }));

  it("finds the component stylesheets it is meant to check", () => {
    // Guards against the glob silently matching nothing after a directory move.
    const names = sheets.map((s) => s.name);
    expect(names).toContain("layout.css");
    expect(names).toContain("ThemeToggle.css");
    expect(names.length).toBeGreaterThanOrEqual(8);
  });

  it.each([
    "AuroraBackground.css",
    "ComposerGlow.css",
    "LoaderMorphing.css",
    "SidebarSearch.css",
    "ThemeToggle.css",
  ])("%s has balanced comments", (name) => {
    const text = sheets.find((s) => s.name === name)?.text ?? "";
    let depth = 0;
    let openedAt = -1;
    for (let i = 0; i < text.length - 1; i++) {
      if (text[i] === "/" && text[i + 1] === "*") {
        if (depth === 0) openedAt = i;
        depth++;
        i++;
      } else if (text[i] === "*" && text[i + 1] === "/") {
        depth--;
        i++;
      }
    }
    if (depth !== 0) {
      const line = text.slice(0, openedAt).split("\n").length;
      expect.fail(`${name}: unclosed comment opened on line ${line}`);
    }
    expect(depth).toBe(0);
  });

  it("keeps the theme toggle's geometry after comment stripping", () => {
    // The exact failure the comment check above exists to catch. These are the
    // declarations whose absence produced the full-width glyphs.
    const toggle =
      sheets.find((s) => s.name === "ThemeToggle.css")?.text ?? "";
    const stripped = toggle.replace(/\/\*[\s\S]*?\*\//g, "");
    const required = [
      ".theme-toggle {",
      "--tt-knob:",
      "--tt-inset:",
      "--tt-travel:",
      "--tt-track-w:",
      "--tt-track-h:",
      "--tt-border:",
      "position: relative;",
      "-webkit-app-region: no-drag;",
    ];
    const missing = required.filter((r) => !stripped.includes(r));
    expect(
      missing,
      "swallowed by an unterminated comment: " + missing.join(", "),
    ).toEqual([]);
  });

  it("keeps the crescent's bite proportional to the knob", () => {
    // The knob is a disc and the bite is a second disc laid over its upper right.
    // The bite has to be sized in percent, not pixels, so it tracks the knob; and
    // it has to stay inside `.knob`'s clip, or the horns get painted onto the
    // pill instead of being cut by the disc edge.
    const toggle =
      sheets.find((s) => s.name === "ThemeToggle.css")?.text ?? "";
    const stripped = toggle.replace(/\/\*[\s\S]*?\*\//g, "");
    expect(stripped).toContain("width: var(--tt-knob);");
    expect(stripped).toContain("height: var(--tt-knob);");
    // A disc, not a square.
    expect(stripped).toMatch(/\.knob\s*\{[^}]*border-radius:\s*50%;/);
    // The bite exists and is a percentage of the knob.
    expect(stripped).toMatch(/\.knob-bite\s*\{[^}]*--tt-bite:\s*\d/);
    expect(stripped).toMatch(/\.knob-bite\s*\{[^}]*width:\s*var\(--tt-bite\);/);
    expect(stripped).toMatch(/\.knob-bite\s*\{[^}]*border-radius:\s*50%;/);
    // Light mode collapses it to nothing so the disc reads as a plain circle.
    expect(stripped).toMatch(/\.knob-bite\s*\{[^}]*transform:\s*scale\(0\);/);
  });
});

describe("generated tokens", () => {
  const themes = fs.readFileSync(
    path.resolve(__dirname, "../src/renderer/src/themes.css"),
    "utf8",
  );

  it("defines the palette in themes.css, not layout.css", () => {
    expect(themes).toContain("--ds-bg-primary:");
    expect(themes).toContain("--ds-text-primary:");
  });

  it("every --ds token used in layout.css is defined", () => {
    const used = new Set(
      [...css.matchAll(/var\((--ds-[a-z0-9-]+)\)/g)].map((m) => m[1]!),
    );
    const defined = new Set(
      [...themes.matchAll(/(--ds-[a-z0-9-]+)\s*:/g)].map((m) => m[1]!),
    );
    const missing = [...used].filter((t) => !defined.has(t));
    expect(missing, "undefined tokens: " + missing.join(", ")).toEqual([]);
  });
});
