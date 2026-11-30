#!/usr/bin/env node
/**
 * Generate `themes.css` from `themes.ts`.
 *
 * The palette lives in TypeScript because the picker, the contrast tests and the
 * renderer all read it; the stylesheet has to exist before first paint, so it is
 * generated rather than imported at runtime. One source of truth.
 *
 * The module is imported for real rather than parsed with a regex. It used to be
 * regex-parsed, which broke the moment the palettes stopped being plain object
 * literals: `derive(seed)` is a call, and a regex cannot evaluate one. Importing
 * through a tiny esbuild transform keeps the generator honest — whatever the
 * module actually computes is what gets written.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";


const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// Node 24 strips TypeScript types natively, so the module is imported directly.
// The earlier regex parse broke as soon as the palettes stopped being plain object
// literals - derive(seed) is a call, and a regex cannot evaluate one.
const themesPath = path.join(root, "src/core/themes.ts");
const { PALETTES, THEME_OPTIONS } = await import("file:///" + themesPath.replace(/\\/g, "/"));

/** camelCase palette key -> `--ds-*` custom property. */
const VAR = {
  bgPrimary: "--ds-bg-primary",
  bgSidebar: "--ds-bg-sidebar",
  bgSecondary: "--ds-bg-secondary",
  bgTertiary: "--ds-bg-tertiary",
  bgInset: "--ds-bg-inset",
  bgUnder: "--ds-bg-under",
  bgElevated: "--ds-bg-elevated",
  bgElevatedOpaque: "--ds-bg-elevated-opaque",
  bgHover: "--ds-bg-hover",
  bgActive: "--ds-bg-active",
  bgComposer: "--ds-bg-composer",
  bgChip: "--ds-bg-chip",
  textPrimary: "--ds-text-primary",
  textSecondary: "--ds-text-secondary",
  textMuted: "--ds-text-muted",
  textFaint: "--ds-text-faint",
  borderDefault: "--ds-border-default",
  borderSubtle: "--ds-border-subtle",
  borderStrong: "--ds-border-strong",
  tile: "--ds-tile",
  tileHover: "--ds-tile-hover",
  tileDeep: "--ds-tile-deep",
  raised: "--ds-raised",
  raisedShadow: "--ds-raised-shadow",
  accent: "--ds-accent",
  accentHover: "--ds-accent-hover",
  accentSoft: "--ds-accent-soft",
  fieldBg: "--ds-settings-field-bg",
  fieldInsetBg: "--ds-field-inset-bg",
  switchTrackOff: "--ds-switch-track-off",
  switchKnobOff: "--ds-switch-knob-off",
  switchKnobOn: "--ds-switch-knob-on",
  themeToggleTrackNight: "--ds-theme-toggle-track-night",
  themeToggleTrackDay: "--ds-theme-toggle-track-day",
  themeToggleInk: "--ds-theme-toggle-ink",
  themeToggleSunInk: "--ds-theme-toggle-sun-ink",
  themeToggleSunCore: "--ds-theme-toggle-sun-core",
  themeToggleSun: "--ds-theme-toggle-sun",
  themeToggleRing: "--ds-theme-toggle-ring",
  thinkingCodeBg: "--ds-thinking-code-bg",
  codeHeadBg: "--ds-code-head-bg",
  codeHoverBg: "--ds-code-hover-bg",
  scrim: "--ds-scrim",
  modalVeil: "--ds-modal-veil",
  toolRowBg: "--ds-tool-row-bg",
  sendDisabledBg: "--ds-send-disabled-bg",
  sendDisabledFg: "--ds-send-disabled-fg",
  placeholderInk: "--ds-placeholder-ink",
  success: "--ds-success",
  warning: "--ds-warning",
  error: "--ds-error",
  info: "--ds-info",
  purple: "--ds-purple",
  shadowDialog: "--ds-shadow-dialog",
  shadowComposer: "--ds-shadow-composer",
};

/*
 * Frosted-glass material, shared by the sidebar rows and any other card that
 * sits on top of the animated background.
 *
 * These are *materials*, not colours, so they cannot be derived from a seed the
 * way the palette is: translucent white over translucent white is what glass
 * is, and the alpha has to be tuned by looking at it. What they must do is flip
 * as a whole between two recipes, because the two backdrops are opposite:
 *
 *   light — glass is a bright pane on a dim bed, so the fill is mostly opaque
 *           white and the edge is a white highlight;
 *   dark  — glass is a *darker* pane with a lit rim. White at low alpha on a dark
 *           bed reads as grey paint, and a strong fill reads as a white slab lit
 *           from inside (measured: 42%-white over a #10151B bed lands at
 *           #74777B, seven times the bed's brightness).
 *
 * layout.css may not hardcode hex — tests/stylesheet-integrity.test.ts asserts it
 * uses these tokens — so the recipes themselves live here.
 */
const GLASS_LIGHT = {
  "--ds-glass-fill": "color-mix(in oklab, #ffffff 62%, transparent)",
  "--ds-glass-fill-hover": "color-mix(in oklab, #ffffff 82%, transparent)",
  "--ds-glass-fill-active": "color-mix(in oklab, #ffffff 94%, transparent)",
  "--ds-glass-row-fill": "color-mix(in oklab, #ffffff 52%, transparent)",
  "--ds-glass-row-fill-hover": "color-mix(in oklab, #ffffff 74%, transparent)",
  "--ds-glass-edge-top": "color-mix(in oklab, #ffffff 100%, transparent)",
  "--ds-glass-border": "color-mix(in oklab, #ffffff 88%, transparent)",
  "--ds-glass-border-subtle": "color-mix(in oklab, #1f2937 7%, transparent)",
  "--ds-glass-edge-mid": "color-mix(in oklab, #1f2937 9%, transparent)",
  "--ds-glass-edge-low": "color-mix(in oklab, #1f2937 6%, transparent)",
  "--ds-glass-sheen": "color-mix(in oklab, #ffffff 72%, transparent)",
  "--ds-glass-outer":
    "0 1px 2px color-mix(in oklab, #1f2937 8%, transparent), 0 4px 12px -6px color-mix(in oklab, #1f2937 22%, transparent)",
  "--ds-glass-outer-hover":
    "0 1px 2px color-mix(in oklab, #1f2937 10%, transparent), 0 8px 20px -8px color-mix(in oklab, #1f2937 30%, transparent)",
  "--ds-glass-outer-active":
    "0 1px 2px color-mix(in oklab, #1f2937 12%, transparent), 0 6px 16px -6px color-mix(in oklab, #1f2937 26%, transparent)",
  "--ds-glass-ring-active": "0 0 0 1.5px color-mix(in oklab, #245bce 52%, transparent)",
  "--ds-glass-veil": "color-mix(in oklab, #dfe4ee 46%, transparent)",
  // The transcript's veil is deliberately far weaker than the sidebar's: the
  // sidebar is chrome and can carry heavy frost, the transcript is content and
  // should read as the window's own surface with the aurora almost undiluted.
  "--ds-glass-main-veil": "color-mix(in oklab, #ffffff 14%, transparent)",
  "--ds-glass-spring": "cubic-bezier(0.34, 1.36, 0.5, 1)",
};

const GLASS_DARK = {
  ...GLASS_LIGHT,
  "--ds-glass-fill": "color-mix(in oklab, #ffffff 9%, transparent)",
  "--ds-glass-fill-hover": "color-mix(in oklab, #ffffff 15%, transparent)",
  "--ds-glass-fill-active": "color-mix(in oklab, #ffffff 18%, transparent)",
  "--ds-glass-row-fill": "color-mix(in oklab, #ffffff 6%, transparent)",
  "--ds-glass-row-fill-hover": "color-mix(in oklab, #ffffff 11%, transparent)",
  "--ds-glass-edge-top": "color-mix(in oklab, #ffffff 32%, transparent)",
  "--ds-glass-border": "color-mix(in oklab, #ffffff 11%, transparent)",
  "--ds-glass-border-subtle": "color-mix(in oklab, #ffffff 6%, transparent)",
  "--ds-glass-edge-mid": "color-mix(in oklab, #ffffff 12%, transparent)",
  "--ds-glass-edge-low": "color-mix(in oklab, #ffffff 3%, transparent)",
  "--ds-glass-sheen": "color-mix(in oklab, #ffffff 26%, transparent)",
  "--ds-glass-outer":
    "0 1px 2px color-mix(in oklab, #000000 60%, transparent), 0 4px 12px -6px color-mix(in oklab, #000000 75%, transparent)",
  "--ds-glass-outer-hover":
    "0 1px 2px color-mix(in oklab, #000000 65%, transparent), 0 8px 20px -8px color-mix(in oklab, #000000 85%, transparent)",
  "--ds-glass-outer-active":
    "0 1px 2px color-mix(in oklab, #000000 62%, transparent), 0 6px 16px -6px color-mix(in oklab, #000000 80%, transparent)",
  "--ds-glass-ring-active": "0 0 0 1px color-mix(in oklab, #a4c2f4 30%, transparent)",
  "--ds-glass-veil": "color-mix(in oklab, #0a0c10 34%, transparent)",
  "--ds-glass-main-veil": "color-mix(in oklab, #0a0c10 12%, transparent)",
};

/** The glass recipe a palette of this scheme should carry. */
const glassFor = (palette) => (palette.scheme === "dark" ? GLASS_DARK : GLASS_LIGHT);

function block(selector, palette, indent = "") {
  const lines = Object.entries(VAR)
    .filter(([key]) => palette[key] !== undefined)
    .map(([key, cssVar]) => `${indent}  ${cssVar}: ${palette[key]};`);
  // The glass material is not a palette key, so it is appended per scheme.
  const glass = glassFor(palette);
  for (const [cssVar, value] of Object.entries(glass)) {
    lines.push(`${indent}  ${cssVar}: ${value};`);
  }
  return `${indent}${selector} {\n${lines.join("\n")}\n${indent}}`;
}

/* The invariant scale: type, radius, font ramp, motion. */
const RAMP = `
/* Type, radius and font ramp — identical in both themes. */
:root {
  --font-scale: 1;

  /* Platform UI stack; see FONT_STACK in src/core/themes.ts. */
  --font-sans: -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei UI", "Microsoft YaHei",
    "PingFang SC", "Noto Sans SC", "MiSans", system-ui, sans-serif;
  --font-mono: ui-monospace, "Cascadia Mono", "Cascadia Code", "SFMono-Regular", Menlo, Monaco,
    Consolas, "Liberation Mono", "Courier New", "Noto Sans SC", monospace;
  --font-display: var(--font-sans);

  --text-3xs: calc(10.5px * var(--font-scale));
  --text-2xs: calc(11px * var(--font-scale));
  --text-xs: calc(11px * var(--font-scale));
  --text-xs-plus: calc(11.5px * var(--font-scale));
  --text-sm: calc(12px * var(--font-scale));
  --text-sm-plus: calc(12.5px * var(--font-scale));
  --text-md: calc(13px * var(--font-scale));
  --text-md-plus: calc(13.5px * var(--font-scale));
  --text-base: calc(14px * var(--font-scale));
  --text-base-plus: calc(15px * var(--font-scale));
  --text-lg: calc(16px * var(--font-scale));
  --text-lg-plus: calc(18px * var(--font-scale));
  --text-xl: calc(20px * var(--font-scale));
  --text-2xl: calc(28px * var(--font-scale));

  --font-weight-normal: 400;
  --font-weight-medium: 500;
  --font-weight-medium-plus: 520;
  --font-weight-strong: 560;
  --font-weight-semibold: 600;

  --leading-none: 1;
  --leading-heading: 1.15;
  --leading-tighter: 1.2;
  --leading-tight: 1.25;
  --leading-compact: 1.3;
  --leading-compact-plus: 1.35;
  --leading-normal: 1.4;
  --leading-body: 1.45;
  --leading-relaxed: 1.5;
  --leading-chat: 1.55;
  --leading-prose: 1.6;
  --leading-row: calc(18px * var(--font-scale));

  --tracking-tighter: -0.03em;
  --tracking-tight: -0.02em;
  --tracking-normal: 0em;
  --tracking-wide: 0.02em;

  --radius-3xs: 4px;
  --radius-2xs: 6px;
  --radius-xs: 8px;
  --radius-sm: 10px;
  --radius-md: 12px;
  --radius-md-plus: 14px;
  --radius-lg: 16px;
  --radius-lg-plus: 18px;
  --radius-xl: 20px;
  --radius-2xl: 24px;
  --radius-full: 9999px;
  --radius-round: 50%;

  /* Chrome geometry, shared by the shell and the panels. */
  --ds-toolbar-height: 46px;
  --ds-control-size: 28px;
  --ds-sidebar-width: clamp(240px, 275px, min(520px, calc(100vw - 320px)));
  --ds-field-height: calc(18px + var(--text-base) * var(--leading-body));
  --ds-composer-radius: var(--radius-xl);
  --ds-chat-max-width: 760px;

  --motion-duration-fast: 150ms;
  --motion-duration-normal: 200ms;
  --motion-duration-slow: 300ms;
  --motion-ease-out: cubic-bezier(0.22, 1, 0.36, 1);
  --motion-ease-in: cubic-bezier(0.4, 0, 1, 1);
  --motion-ease-standard: cubic-bezier(0.2, 0, 0, 1);
}`;

// One block per palette. Every concrete theme gets its own selector so the
// inline boot script can set `data-theme` before first paint.
const themeBlocks = Object.keys(PALETTES).map((id) => {
  const scheme = PALETTES[id].scheme;
  // A dark palette must also match `html` for the same reason PI-Web writes
  // both: the boot script sets the attribute on <html>, and a bare
  // `[data-theme]` selector would not beat `:root`.
  const selector =
    scheme === "dark"
      ? `html[data-theme="${id}"], [data-theme="${id}"]`
      : `html[data-theme="${id}"], [data-theme="${id}"]`;
  return block(selector, PALETTES[id]);
});

const out = [
  "/* Generated by scripts/gen-themes.mjs — edit src/core/themes.ts instead. */",
  "",
  RAMP,
  "",
  "/* ---------------------------------------------------------------- themes --- */",
  "",
  ...themeBlocks.flatMap((b) => [b, ""]),
  "/* Before the inline script runs, follow the OS preference. */",
  "@media (prefers-color-scheme: dark) {",
  block(":root:not([data-theme])", PALETTES.dark, "  "),
  "}",
  "",
  "@media (prefers-color-scheme: light) {",
  block(":root:not([data-theme])", PALETTES.light, "  "),
  "}",
  "",
].join("\n");

// Explicit utf8: the default writes raw bytes on some Windows shells, which
// turns every Chinese comment in the output into mojibake.
fs.writeFileSync(path.join(root, "src/renderer/src/themes.css"), out, "utf8");
console.log(`themes.css written, ${Object.keys(PALETTES).length} themes:`, Object.keys(PALETTES).join(", "));
console.log(`picker offers ${THEME_OPTIONS.length} options`);
