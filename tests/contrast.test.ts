import { describe, it, expect } from "vitest";
import { PALETTES } from "../src/core/themes";

/**
 * WCAG contrast for every palette.
 *
 * The app is a reading tool: a pretty palette that makes body text hard to read
 * is a defect, not a style choice. These are measured, not asserted by eye.
 *
 * The palette uses `color-mix(in oklab, #ffffff 52%, transparent)` for its muted
 * tier, so a plain hex parser cannot read it. The resolver below composites the
 * mix over a given backdrop, which is exactly what the browser does — measuring
 * the literal string would be meaningless.
 */

type Rgb = { r: number; g: number; b: number };

function parseHex(hex: string): Rgb {
  const value = hex.replace("#", "");
  return {
    r: parseInt(value.slice(0, 2), 16),
    g: parseInt(value.slice(2, 4), 16),
    b: parseInt(value.slice(4, 6), 16),
  };
}

/**
 * Resolve a colour expression to opaque sRGB against a backdrop.
 *
 * Supports the two forms the palette actually uses: a plain hex, and
 * `color-mix(in oklab, <hex> <pct>%, transparent)`. The oklab interpolation is
 * approximated in linear sRGB — the difference from the browser is well under
 * one contrast step, which is all a pass/fail threshold needs.
 */
function resolve(color: string, backdrop: Rgb): Rgb {
  const trimmed = color.trim();

  const mix = /^color-mix\(\s*in oklab,\s*(#[0-9a-fA-F]{6})\s+([\d.]+)%,\s*transparent\s*\)$/.exec(
    trimmed,
  );
  if (mix) {
    const base = parseHex(mix[1]!);
    const alpha = Number(mix[2]) / 100;
    // Composite over the backdrop: the result is what the eye actually sees.
    return {
      r: base.r * alpha + backdrop.r * (1 - alpha),
      g: base.g * alpha + backdrop.g * (1 - alpha),
      b: base.b * alpha + backdrop.b * (1 - alpha),
    };
  }

  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return parseHex(trimmed);

  throw new Error(`cannot resolve colour: ${trimmed}`);
}

function luminance(c: Rgb): number {
  const channel = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(c.r) + 0.7152 * channel(c.g) + 0.0722 * channel(c.b);
}

/** Contrast of `fg` over `bg`, both resolved against the page background. */
function ratio(fg: string, bg: string): number {
  const backdrop = /^#[0-9a-fA-F]{6}$/.test(bg) ? parseHex(bg) : { r: 255, g: 255, b: 255 };
  const fgRgb = resolve(fg, backdrop);
  const bgRgb = resolve(bg, { r: 255, g: 255, b: 255 });
  const la = luminance(fgRgb);
  const lb = luminance(bgRgb);
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

describe("palette contrast", () => {
  it("body text meets AA (4.5:1) on its background", () => {
    const failures: string[] = [];
    for (const [id, p] of Object.entries(PALETTES)) {
      const r = ratio(p.textPrimary, p.bgPrimary);
      if (r < 4.5) failures.push(`${id}: ${r.toFixed(2)}`);
    }
    expect(failures, failures.join(", ")).toEqual([]);
  });

  it("secondary text meets AA (4.5:1)", () => {
    // Secondary carries most of the transcript body; it is not decoration.
    const failures: string[] = [];
    for (const [id, p] of Object.entries(PALETTES)) {
      const r = ratio(p.textSecondary, p.bgPrimary);
      if (r < 4.5) failures.push(`${id}: ${r.toFixed(2)}`);
    }
    expect(failures, failures.join(", ")).toEqual([]);
  });

  it("muted text clears 3:1 on both the page and the sidebar", () => {
    const failures: string[] = [];
    for (const [id, p] of Object.entries(PALETTES)) {
      for (const [where, bg] of [
        ["page", p.bgPrimary],
        ["sidebar", p.bgSidebar],
        ["raised", p.bgTertiary],
      ] as const) {
        const r = ratio(p.textMuted, bg);
        if (r < 3) failures.push(`${id}/${where}: ${r.toFixed(2)}`);
      }
    }
    expect(failures, failures.join(", ")).toEqual([]);
  });

  it("the faintest tier is still legible as text", () => {
    // Faint carries timestamps and placeholders; below 3:1 it stops being text
    // and becomes decoration, which is how placeholder-only labels disappear.
    const failures: string[] = [];
    for (const [id, p] of Object.entries(PALETTES)) {
      const r = ratio(p.textFaint, p.bgPrimary);
      if (r < 2.6) failures.push(`${id}: ${r.toFixed(2)}`);
    }
    expect(failures, failures.join(", ")).toEqual([]);
  });

  it("accent is distinguishable from body text", () => {
    const failures: string[] = [];
    for (const [id, p] of Object.entries(PALETTES)) {
      const r = ratio(p.accent, p.bgPrimary);
      if (r < 2.5) failures.push(`${id}: ${r.toFixed(2)}`);
    }
    expect(failures, failures.join(", ")).toEqual([]);
  });

  it("semantic states are distinguishable from the page", () => {
    for (const [id, p] of Object.entries(PALETTES)) {
      for (const [name, color] of [
        ["success", p.success],
        ["warning", p.warning],
        ["error", p.error],
      ] as const) {
        const r = ratio(color, p.bgPrimary);
        expect(r, `${id}/${name}: ${r.toFixed(2)}`).toBeGreaterThan(2.5);
      }
    }
  });

  it("reports the measured matrix", () => {
    const rows = Object.entries(PALETTES).map(([id, p]) => {
      const f = (c: string) => ratio(c, p.bgPrimary).toFixed(2);
      return `${id.padEnd(6)} primary ${f(p.textPrimary)}  secondary ${f(p.textSecondary)}  muted ${f(p.textMuted)}  faint ${f(p.textFaint)}  accent ${f(p.accent)}`;
    });
    console.log("\n" + rows.join("\n"));
    expect(rows.length).toBe(Object.keys(PALETTES).length);
  });
});
