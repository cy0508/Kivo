#!/usr/bin/env node
/**
 * Migrate component CSS from the old flat palette names to the `--ds-*` tokens.
 *
 * The old names (`--bg`, `--text`, `--text-dim`, ...) mapped one-to-one onto
 * PI-Desktop’s semantic slots, so the rename is mechanical. Doing it with a
 * script rather than by hand matters: 239 occurrences across one file is exactly
 * where a hand edit silently drops a rule.
 *
 * Longest keys are replaced first, so `--text-muted` is not clobbered by the
 * `--text` rule.
 */

import fs from "node:fs";
import path from "node:path";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\//, "")), "..");
const file = path.join(root, "src/renderer/src/layout.css");

const MAP = {
  // Surfaces
  "--bg-panel": "--ds-bg-sidebar",
  "--bg-selected": "--ds-bg-active",
  "--bg-subtle": "--ds-bg-tertiary",
  "--bg-hover": "--ds-bg-hover",
  "--bg": "--ds-bg-primary",
  // Text
  "--text-muted": "--ds-text-secondary",
  "--text-dim": "--ds-text-muted",
  "--text": "--ds-text-primary",
  // Lines
  "--border": "--ds-border-default",
  // Accent
  "--accent-contrast": "--ds-bg-primary",
  "--accent-hover": "--ds-accent-hover",
  "--accent": "--ds-accent",
  // States
  "--danger": "--ds-error",
  "--success": "--ds-success",
  // Transcript surfaces
  "--user-bg": "--ds-bg-tertiary",
  "--assistant-bg": "--ds-bg-secondary",
  "--tool-bg": "--ds-tool-row-bg",
};

let css = fs.readFileSync(file, "utf8");

// Sort by length descending so no shorter name matches inside a longer one.
const keys = Object.keys(MAP).sort((a, b) => b.length - a.length);

let total = 0;
for (const from of keys) {
  const to = MAP[from];
  const pattern = new RegExp(`var\\(${from.replace(/-/g, "\\-")}\\)`, "g");
  const before = css;
  css = css.replace(pattern, `var(${to})`);
  if (before !== css) total += (before.match(pattern) ?? []).length;
}

fs.writeFileSync(file, css, "utf8");
console.log(`migrated ${total} token references in layout.css`);
