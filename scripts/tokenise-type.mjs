#!/usr/bin/env node
/**
 * Replace hardcoded font sizes and radii with the token ramp.
 *
 * PI-Desktop forbids raw px values for font-size, line-height, letter-spacing and
 * border-radius, and enforces it with a lint script. The reason is concrete: a
 * hardcoded `12.5px` does not follow `--font-scale`, so when the user raises the
 * Appearance text size, that element alone stays small — the bug shows up as one
 * stray label in a UI that otherwise scaled.
 *
 * Sizes that have no exact step are snapped to the nearest one. Sub-10px values
 * have no step either, so they map to the smallest (10.5px) rather than staying
 * outside the system.
 */

import fs from "node:fs";
import path from "node:path";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\//, "")), "..");

/** px value -> token name. Snapped to the ramp, not rounded to nearest pixel. */
const FONT = {
  "8px": "--text-3xs",
  "9px": "--text-3xs",
  "9.5px": "--text-3xs",
  "10px": "--text-3xs",
  "10.5px": "--text-3xs",
  "11px": "--text-xs",
  "11.5px": "--text-xs-plus",
  "12px": "--text-sm",
  "12.5px": "--text-sm-plus",
  "13px": "--text-md",
  "13.5px": "--text-md-plus",
  "14px": "--text-base",
  "14.5px": "--text-base",
  "15px": "--text-base-plus",
  "16px": "--text-lg",
  "17px": "--text-lg",
  "18px": "--text-lg-plus",
  "19px": "--text-lg-plus",
  "20px": "--text-xl",
  "25px": "--text-2xl",
  "28px": "--text-2xl",
};

/** Old radius names -> the new ladder. `--radius` and `--radius-lg` were the
 *  composer and card levels; the ladder calls them md and xl. */
const RADIUS = {
  "--radius-pill": "--radius-full",
  "--radius-lg": "--radius-xl",
  "--radius-sm": "--radius-sm",
};

const files = fs
  .readdirSync(path.join(root, "src/renderer/src"))
  .filter((f) => f.endsWith(".css") && f !== "themes.css");

let changed = 0;

for (const name of files) {
  const file = path.join(root, "src/renderer/src", name);
  let css = fs.readFileSync(file, "utf8");
  const before = css;

  // font-size / line-height values in px.
  css = css.replace(/font-size:\s*([0-9.]+)px/g, (whole, px) => {
    const token = FONT[`${px}px`];
    return token ? `font-size: var(${token})` : whole;
  });

  // line-height: snap to the ramp. 1.72/1.7/1.65 are prose-ish values that map
  // to --leading-prose; a bare 1 maps to --leading-none.
  const LEADING = {
    "1": "--leading-none",
    "1.15": "--leading-heading",
    "1.2": "--leading-tighter",
    "1.25": "--leading-tight",
    "1.3": "--leading-compact",
    "1.35": "--leading-compact-plus",
    "1.4": "--leading-normal",
    "1.45": "--leading-body",
    "1.5": "--leading-relaxed",
    "1.55": "--leading-chat",
    "1.6": "--leading-prose",
    "1.65": "--leading-prose",
    "1.7": "--leading-prose",
    "1.72": "--leading-prose",
  };
  css = css.replace(/line-height:\s*([0-9.]+)(?!px|\s*\*)/g, (whole, value) => {
    const token = LEADING[value];
    return token ? `line-height: var(${token})` : whole;
  });

  // font-weight: the ramp names 400/500/520/560/600.
  const WEIGHT = {
    "400": "--font-weight-normal",
    "500": "--font-weight-medium",
    "520": "--font-weight-medium-plus",
    "560": "--font-weight-strong",
    "600": "--font-weight-semibold",
  };
  css = css.replace(/font-weight:\s*(\d{3})(?!\d)/g, (whole, value) => {
    const token = WEIGHT[value];
    return token ? `font-weight: var(${token})` : whole;
  });

  // Radius variables that were renamed.
  for (const [from, to] of Object.entries(RADIUS)) {
    if (from === to) continue;
    css = css.split(`var(${from})`).join(`var(${to})`);
  }

  // Raw px radii: snap to the nearest step on the ladder.
  css = css.replace(/border-radius:\s*([0-9.]+)px(?!\s*\()/g, (whole, px) => {
    const n = Number(px);
    const steps = [4, 6, 8, 10, 12, 14, 16, 18, 20, 24];
    if (n >= 999) return "border-radius: var(--radius-full)";
    if (n > 24) return "border-radius: var(--radius-full)";
    const nearest = steps.reduce((a, b) => (Math.abs(b - n) < Math.abs(a - n) ? b : a));
    const token = {
      4: "3xs", 6: "2xs", 8: "xs", 10: "sm", 12: "md",
      14: "md-plus", 16: "lg", 18: "lg-plus", 20: "xl", 24: "2xl",
    }[nearest];
    return token ? `border-radius: var(--radius-${token})` : whole;
  });

  if (css !== before) {
    fs.writeFileSync(file, css, "utf8");
    changed += 1;
    console.log(`  ${name}`);
  }
}

console.log(`tokenised ${changed} stylesheet(s)`);