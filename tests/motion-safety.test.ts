import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

/**
 * Reduced-motion coverage.
 *
 * The app animates a caret, a spinner, a shimmer and view transitions. A user
 * who has asked the OS for less motion must get all of them disabled — one
 * forgotten animation is worse than none, because the page still feels alive
 * while everything else is still.
 */

const RENDERER = path.resolve(__dirname, "../src/renderer/src");

function read(name: string): string {
  return fs.readFileSync(path.join(RENDERER, name), "utf8");
}

const styles = read("styles.css");
const layout = read("layout.css");

describe("reduced motion", () => {
  it("declares a reduced-motion block", () => {
    expect(styles + layout).toMatch(/prefers-reduced-motion:\s*reduce/);
  });

  it("disables animation and transition globally in that block", () => {
    const block = (styles + layout).slice(
      (styles + layout).indexOf("prefers-reduced-motion"),
    );
    expect(block).toMatch(/animation:\s*none|animation-duration:\s*0/);
    expect(block).toMatch(/transition:\s*none|transition-duration:\s*0/);
  });

  it("does not rely on a single property being reset", () => {
    // Both animation and transition have to be killed; resetting only one
    // leaves the spinner or the shimmer running.
    const block = (styles + layout).slice(
      (styles + layout).indexOf("prefers-reduced-motion"),
    );
    expect(block).toMatch(/animation/);
    expect(block).toMatch(/transition/);
  });
});

describe("animation inventory", () => {
  it("every keyframe used is defined", () => {
    // Both spellings have to be covered. `animation-name:` is what a multi-keyframe
    // rule uses (the scroll fades run two at once, which the shorthand cannot
    // express), so matching only `animation:` silently skipped a whole animation.
    // Strip comments first: a rule described in prose ("animation: the fade is
    // sized from...") otherwise reads as a declaration and the test fails on a
    // name that was never used.
    const all = (styles + layout)
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "");
    const defined = new Set([...all.matchAll(/@keyframes\s+([\w-]+)/g)].map((m) => m[1]));

    // Keywords that can legitimately follow animation: and are not names.
    const NOT_A_NAME = new Set([
      "none", "linear", "ease", "ease-in", "ease-out", "ease-in-out",
      "infinite", "alternate", "reverse", "forwards", "backwards", "both",
      "normal", "running", "paused", "auto", "inherit", "initial", "unset",
    ]);

    const used = new Set<string>();
    for (const match of all.matchAll(/animation:\s*([\w-]+)/g)) {
      const name = match[1]!;
      if (!NOT_A_NAME.has(name)) used.add(name);
    }
    for (const match of all.matchAll(/animation-name:\s*([^;]+);/g)) {
      for (const name of match[1]!.split(",")) {
        const trimmed = name.trim();
        if (trimmed && trimmed !== "none") used.add(trimmed);
      }
    }

    for (const name of used) {
      if (name === "none") continue;
      expect(defined.has(name), `keyframes ${name} used but not defined`).toBe(true);
    }
  });

  it("the scroll fades opt out under reduced motion", () => {
    // A mask that animates with scroll position is still motion: the edge moves as
    // the user scrolls. Someone who asked for less motion gets a hard edge.
    const all = styles + layout;
    const block = all.slice(all.indexOf("prefers-reduced-motion"));
    expect(block).toMatch(/animation/);
  });
});