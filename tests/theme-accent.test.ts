import { describe, expect, it } from "vitest";
import { PALETTES, THEME_IDS } from "../src/core/themes";
import {
  ensureThemeAccentContrast,
  hsvToThemeColor,
  normalizeThemeColor,
  THEME_ACCENT_SWATCHES,
  themeColorToHsv,
  themeAccentTokens,
} from "../src/core/themeAccent";

function luminance(hex: string): number {
  const channels = hex.match(/[\da-f]{2}/gi)!.map((part) => Number.parseInt(part, 16) / 255);
  const linear = channels.map((channel) => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
  return 0.2126 * linear[0]! + 0.7152 * linear[1]! + 0.0722 * linear[2]!;
}

function contrast(a: string, b: string): number {
  const first = luminance(a);
  const second = luminance(b);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

describe("custom theme accent", () => {
  it("normalizes three- and six-digit HEX colors and rejects invalid input", () => {
    expect(normalizeThemeColor("#abc")).toBe("#aabbcc");
    expect(normalizeThemeColor("245BCE")).toBe("#245bce");
    expect(normalizeThemeColor("#abcd")).toBeNull();
    expect(normalizeThemeColor("red")).toBeNull();
  });

  it("converts between HEX and HSV for the custom picker", () => {
    expect(themeColorToHsv("#ff0000")).toEqual({ h: 0, s: 100, v: 100 });
    expect(hsvToThemeColor(120, 100, 100)).toBe("#00ff00");
    expect(hsvToThemeColor(240, 100, 100)).toBe("#0000ff");
  });

  it("preserves accessible contrast across every built-in theme surface", () => {
    for (const id of THEME_IDS) {
      const palette = PALETTES[id];
      const surfaces = [
        palette.bgPrimary,
        palette.bgSidebar,
        palette.bgSecondary,
        palette.bgTertiary,
        palette.bgInset,
        palette.bgHover,
      ];
      const colors = ["#facc15", ...THEME_ACCENT_SWATCHES.map((swatch) => swatch.color)];
      for (const color of colors) {
        const accent = ensureThemeAccentContrast(color, surfaces);
        for (const surface of surfaces) {
          expect(contrast(accent, surface), `${id}: ${accent} on ${surface}`).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });

  it("derives semantic accent and selected-state tokens without changing text colors", () => {
    const tokens = themeAccentTokens("#facc15", PALETTES.light);
    expect(tokens["--ds-accent"]).toMatch(/^#[\da-f]{6}$/);
    expect(tokens["--ds-accent-hover"]).toMatch(/^#[\da-f]{6}$/);
    expect(tokens["--ds-bg-sidebar"]).toContain("color-mix");
    expect(tokens["--ds-bg-hover"]).toContain("color-mix");
    expect(tokens["--ds-bg-active"]).toContain("color-mix");
    expect(tokens["--ds-bg-chip"]).toContain("color-mix");
    expect(tokens).not.toHaveProperty("--ds-text-primary");
  });
});
