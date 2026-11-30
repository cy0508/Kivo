import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  THEME_OPTIONS,
  THEME_IDS,
  PALETTES,
  isThemeId,
  resolveTheme,
  THEME_STORAGE_KEY,
  TYPE_SCALE,
  RADIUS_SCALE,
  FONT_STACK,
  FONT_DISPLAY,
} from "../src/core/themes";

/**
 * Theme catalogue and token system.
 *
 * Two schemes plus "follow system" — the constraint is deliberate. A long palette
 * list looks good in a picker and then makes every screenshot inconsistent, and
 * the design language only works if colour means something.
 *
 * The generated themes.css is verified here too: it is produced by a script, so a
 * typo in the script would silently ship an unstyled app.
 */

describe("theme catalogue", () => {
  it("exposes every palette through an option", () => {
    const ids = THEME_OPTIONS.map((o) => o.id).filter((id) => id !== "auto");
    expect(new Set(ids)).toEqual(new Set(Object.keys(PALETTES)));
  });

  it("has unique ids", () => {
    const ids = THEME_OPTIONS.map((o) => o.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("ships the full PI-Web catalogue", () => {
    // 13 palettes, matching PI-Web: 2 defaults, 4 light variants, 4 dark variants,
    // a high-contrast pair and Zenburn. The count is pinned rather than derived so
    // that deleting one is a deliberate act, not a silent regression.
    expect(Object.keys(PALETTES).sort()).toEqual([...THEME_IDS].sort());
    expect(THEME_IDS.length).toBe(13);
  });

  it("every palette declares a scheme that matches its id family", () => {
    for (const id of THEME_IDS) {
      const expected = id.includes("light") ? "light" : id.includes("dark") ? "dark" : null;
      if (expected) {
        expect(PALETTES[id].scheme, id).toBe(expected);
      }
    }
  });

  it("has both schemes represented", () => {
    // A catalogue that is all dark is a catalogue with one usable theme for
    // daylight work.
    const schemes = new Set(Object.values(PALETTES).map((p) => p.scheme));
    expect(schemes).toEqual(new Set(["light", "dark"]));
  });

  it("every palette defines the full token set", () => {
    // The list is derived from the type, not written out, so adding a token
    // without a value in one palette fails here instead of rendering as
    // `undefined` at runtime.
    const dark = Object.keys(PALETTES.dark).filter((k) => k !== "scheme").sort();
    const light = Object.keys(PALETTES.light).filter((k) => k !== "scheme").sort();
    expect(light).toEqual(dark);
    for (const [id, palette] of Object.entries(PALETTES)) {
      for (const [key, value] of Object.entries(palette)) {
        if (key === "scheme") continue;
        expect(String(value), `${id}.${key}`).not.toBe("");
      }
    }
  });

  it("every colour token is a usable css value", () => {
    const hex = /^#[0-9a-f]{6}$/i;
    const mix = /^color-mix\(in oklab, #([0-9a-f]{6}) [\d.]+%, transparent\)$/i;
    const shadow = /^(-?[\d.]+px\s|0 )/;
    for (const [id, palette] of Object.entries(PALETTES)) {
      for (const [key, value] of Object.entries(palette)) {
        if (key === "scheme") continue;
        // Shadow tokens are legitimate non-colour values.
        if (key.startsWith("shadow") || key === "raisedShadow") {
          expect(shadow.test(value), `${id}.${key} = ${value}`).toBe(true);
          continue;
        }
        expect(hex.test(value) || mix.test(value), `${id}.${key} = ${value}`).toBe(true);
      }
    }
  });

  it("text and background differ in every palette", () => {
    for (const [id, p] of Object.entries(PALETTES)) {
      expect(p.textPrimary.toLowerCase()).not.toBe(p.bgPrimary.toLowerCase());
    }
  });

  it("the dark palette is darker than the light one", () => {
    const luma = (hex: string) => {
      const n = parseInt(hex.slice(1), 16);
      return ((n >> 16) & 255) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114;
    };
    expect(luma(PALETTES.dark.bgPrimary)).toBeLessThan(40);
    expect(luma(PALETTES.light.bgPrimary)).toBeGreaterThan(240);
  });

  it("the sidebar is distinguishable from the page", () => {
    // If the two were equal the column would lose its seam and the whole
    // three-pane structure would read as one flat field.
    for (const [id, p] of Object.entries(PALETTES)) {
      expect(p.bgSidebar.toLowerCase(), id).not.toBe(p.bgPrimary.toLowerCase());
    }
  });
});

describe("resolution", () => {
  it("resolves auto to the system preference", () => {
    expect(resolveTheme("auto", true)).toBe("dark");
    expect(resolveTheme("auto", false)).toBe("light");
  });

  it("keeps an explicit choice regardless of the system", () => {
    expect(resolveTheme("light", true)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");
  });

  it("validates theme ids", () => {
    expect(isThemeId("dark")).toBe(true);
    expect(isThemeId("auto")).toBe(true);
    expect(isThemeId("purple")).toBe(false);
    expect(isThemeId(null)).toBe(false);
  });

  it("uses a namespaced storage key", () => {
    expect(THEME_STORAGE_KEY.startsWith("unix")).toBe(true);
  });
});

describe("type and radius ramp", () => {
  it("the type scale is ascending", () => {
    const values = Object.values(TYPE_SCALE).map((v) => Number.parseFloat(v));
    const unique = [...new Set(values)];
    expect(unique).toEqual([...unique].sort((a, b) => a - b));
  });

  it("the radius scale is ascending and ends in a full pill", () => {
    const values = Object.values(RADIUS_SCALE).map((v) => Number.parseFloat(v));
    const unique = [...new Set(values)];
    expect(unique).toEqual([...unique].sort((a, b) => a - b));
    expect(RADIUS_SCALE.full).toBe("9999px");
  });

  it("the stacks are locally available faces, not webfonts", () => {
    // A webfont needs a network fetch at boot, and this app has to work offline on
    // a first run with nothing installed. Every entry must be an installed face or
    // a generic family — never a URL or a @font-face alias.
    for (const stack of [FONT_STACK.sans, FONT_STACK.mono]) {
      expect(stack).not.toContain("url(");
      expect(stack).not.toContain("http");
    }
    expect(FONT_STACK.mono.endsWith("monospace")).toBe(true);
    expect(FONT_STACK.sans.endsWith("sans-serif")).toBe(true);
  });

  it("the body stack leads with the platform UI sans-serif faces", () => {
    const first = FONT_STACK.sans.split(",")[0]!.trim().replace(/"/g, "");
    expect(first).toBe("-apple-system");
    expect(FONT_STACK.sans).not.toMatch(/YouYuan|幼圆/);
    expect(FONT_STACK.sans).toContain("Segoe UI");
    expect(FONT_STACK.sans).toContain("Microsoft YaHei UI");
  });

  it("includes Chinese-capable fallbacks after the platform UI faces", () => {
    const order = FONT_STACK.sans.split(",").map((s) => s.trim().replace(/"/g, ""));
    const ui = order.indexOf("Segoe UI");
    const windowsCjk = order.indexOf("Microsoft YaHei UI");
    const macCjk = order.indexOf("PingFang SC");
    expect(windowsCjk).toBeGreaterThan(ui);
    expect(macCjk).toBeGreaterThan(ui);
  });

  it("uses the UI face for display text while keeping code monospace", () => {
    expect(FONT_DISPLAY).toBe(FONT_STACK.sans);
    expect(FONT_STACK.mono.endsWith("monospace")).toBe(true);
  });
});

describe("generated stylesheet", () => {
  const css = fs.readFileSync(
    path.resolve(__dirname, "../src/renderer/src/themes.css"),
    "utf8",
  );

  it("declares the type ramp", () => {
    expect(css).toContain("--text-base: calc(14px * var(--font-scale))");
    expect(css).toContain("--font-scale: 1");
    expect(css).toContain('--font-sans: -apple-system, BlinkMacSystemFont, "Segoe UI"');
    expect(css).toContain("--font-display: var(--font-sans)");
  });

  it("declares the radius ladder", () => {
    expect(css).toContain("--radius-xl: 20px");
    expect(css).toContain("--radius-full: 9999px");
  });

  it("emits both palettes", () => {
    expect(css).toContain('html[data-theme="light"]');
    expect(css).toContain('html[data-theme="dark"]');
  });

  it("maps every palette token to a --ds variable", () => {
    // A palette field with no CSS counterpart renders as nothing at all.
    for (const key of Object.keys(PALETTES.dark)) {
      if (key === "scheme") continue;
      const kebab = key.replace(/[A-Z]/g, (m) => "-" + m.toLowerCase());
      if (key === "fieldBg") {
        expect(css).toContain("--ds-settings-field-bg");
        continue;
      }
      expect(css, `missing --ds-${kebab}`).toContain(`--ds-${kebab}:`);
    }
  });

  it("carries no mojibake in its comments", () => {
    // The generator once wrote bytes without an explicit encoding, which turned
    // every Chinese comment into replacement characters.
    expect(css).not.toContain("\uFFFD");
  });
});
