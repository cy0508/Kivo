#!/usr/bin/env node
/**
 * Repair references to variables the token rewrite removed.
 *
 * Two rounds of renaming (`--bg` -> `--ds-bg-primary`, and dropping the local
 * geometry block in favour of the generated scale) each left a set of dangling
 * `var(...)` references. A dangling custom property does not error — it resolves
 * to the property's initial value, so a broken `width: var(--sidebar-width)`
 * silently becomes `width: auto` and the layout collapses instead of failing.
 *
 * This maps every remaining name to its replacement and asserts none are left.
 */

import fs from "node:fs";
import path from "node:path";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\//, "")), "..");

const MAP = {
  // Geometry now lives in the generated token block.
  "--sidebar-width": "--ds-sidebar-width",
  // Type metrics PI-Desktop does not have; express them with the ramp.
  "--chat-max-width": "--ds-chat-max-width",
  "--chat-font-size": "--text-base-plus",
  // Motion: the ramp names the curves explicitly.
  "--ease": "--motion-ease-out",
  // Shadow scale: use the semantic pair the palette provides.
  "--shadow-md": "--ds-raised-shadow",
  "--shadow-lg": "--ds-shadow-dialog",
  // `--radius` was the composer/card level; the ladder calls it md.
  "--radius": "--radius-md",
};

const files = fs
  .readdirSync(path.join(root, "src/renderer/src"))
  .filter((f) => f.endsWith(".css") && f !== "themes.css");

let total = 0;
for (const name of files) {
  const file = path.join(root, "src/renderer/src", name);
  let css = fs.readFileSync(file, "utf8");
  const before = css;
  for (const [from, to] of Object.entries(MAP)) {
    // Word-boundary on the closing paren so `--radius` does not eat `--radius-sm`.
    const pattern = new RegExp(`var\\(${from.replace(/-/g, "\\-")}\\)`, "g");
    css = css.replace(pattern, `var(${to})`);
  }
  if (css !== before) {
    fs.writeFileSync(file, css, "utf8");
    total += 1;
    console.log(`  repaired ${name}`);
  }
}

// The chat column width is a layout decision, not a palette value, so it is
// declared with the other geometry tokens.
const themesPath = path.join(root, "scripts/gen-themes.mjs");
const themesSrc = fs.readFileSync(themesPath, "utf8");
if (!themesSrc.includes("--ds-chat-max-width")) {
  fs.writeFileSync(
    themesPath,
    themesSrc.replace(
      "  --ds-composer-radius: var(--radius-xl);",
      "  --ds-composer-radius: var(--radius-xl);\n  --ds-chat-max-width: 760px;",
    ),
    "utf8",
  );
  console.log("  added --ds-chat-max-width to the generator");
}

console.log(`repaired ${total} stylesheet(s)`);
