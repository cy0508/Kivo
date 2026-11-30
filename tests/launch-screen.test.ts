import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

/**
 * Launch screen.
 *
 * The failure this guards against is subtle and was real: the first IPC round-trip
 * finishes in about 70ms on a warm cache, so a launch screen with no floor flashes
 * for less than a frame. It renders correctly in every screenshot and is still
 * never seen by a user. Measured with a frame sampler: 70ms before the floor,
 * ~670ms after.
 */

const ROOT = path.resolve(__dirname, "..");
const app = fs.readFileSync(path.join(ROOT, "src/renderer/src/App.tsx"), "utf8");
const launch = fs.readFileSync(path.join(ROOT, "src/renderer/src/Skeleton.tsx"), "utf8");
const loader = fs.readFileSync(path.join(ROOT, "src/renderer/src/LoaderMorphing.tsx"), "utf8");
const css = fs.readFileSync(path.join(ROOT, "src/renderer/src/layout.css"), "utf8");

describe("launch screen visibility", () => {
  it("holds for a minimum time instead of flashing", () => {
    expect(app).toMatch(/MIN_LAUNCH_MS/);
    expect(app).toMatch(/elapsed < MIN_LAUNCH_MS/);
  });

  it("uses a floor that is short enough not to feel like a delay", () => {
    // Under ~1s reads as "starting"; well under 1s keeps a warm start snappy.
    const m = app.match(/MIN_LAUNCH_MS = (\d+)/);
    expect(m).not.toBeNull();
    const ms = Number(m![1]);
    expect(ms).toBeGreaterThanOrEqual(400);
    expect(ms).toBeLessThanOrEqual(1000);
  });
});

describe("launch screen content", () => {
  it("shows the product mark and name", () => {
    expect(launch).toContain("launch-mark");
    expect(launch).toContain("Kivo");
    expect(launch).toMatch(/src="\.\/icon\.png"/);
  });

  it("shows a status line", () => {
    expect(launch).toContain("launch-step");
    expect(launch).toMatch(/正在启动|正在读取|正在准备/);
    expect(launch).toContain("launch-step-row");
  });

  it("never claims a percentage it does not have", () => {
    // The morphing loader signals activity without inventing a progress percentage.
    expect(launch).toContain("<LoaderMorphing");
    // Comments discuss the percentage, so strip them before looking for a rendered one.
    const code = launch
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "");
    expect(code).not.toMatch(/\d+%/);
    expect(code).not.toMatch(/style=\{\{[^}]*width/);
  });

  it("stops advancing at the last step rather than cycling", () => {
    // Cycling would promise progress that is not happening.
    expect(launch).toMatch(/s < STEPS\.length - 1 \? s \+ 1 : s/);
  });

  it("is announced to assistive technology as a status region", () => {
    expect(launch).toMatch(/role="status"/);
    expect(launch).toMatch(/aria-live="polite"/);
  });
});

describe("launch screen motion", () => {
  // The loader is a CSS keyframes animation now (motion/react was dropped to
  // save ~338 kB of bundle). The reduced-motion contract moved with it: it
  // used to be a useReducedMotion() branch in the component, it is now the
  // @media block in LoaderMorphing.css. These tests assert the behaviour, so
  // they keep passing if the animation is ever rewritten again.
  const morphCss = fs.readFileSync(path.join(ROOT, "src/renderer/src/LoaderMorphing.css"), "utf8");
  const reducedMotionBlock = morphCss.match(
    /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[\s\S]*?\n\}/,
  );

  it("honours reduced motion", () => {
    // Strip comments: the component's header explains which library it replaced.
    const loaderCode = loader.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    expect(loaderCode).not.toContain("motion/react");
    expect(reducedMotionBlock).not.toBeNull();
    // Cancelling outright, not shortening: the global
    // `* { animation-duration: 0.01ms }` reset already applies here, so a
    // shorter duration would make the block cycle faster, not stop it.
    expect(reducedMotionBlock![0]).toMatch(/animation:\s*none/);
  });

  it("keeps the loader visible in a static state when motion is reduced", () => {
    // Cross-checked against the keyframe start so the static state matches the
    // first frame of the animation rather than being an unrelated shape.
    expect(morphCss).toMatch(/@keyframes\s+loader-morph-shape[\s\S]*?0%\s*\{[\s\S]*?border-radius:\s*20%/);
    expect(reducedMotionBlock![0]).toMatch(/border-radius:\s*20%/);
  });
});

describe("hero mark", () => {
  it("uses the product mark, not a decorative glyph", () => {
    const empty = fs.readFileSync(path.join(ROOT, "src/renderer/src/EmptyState.tsx"), "utf8");
    expect(empty).toMatch(/src="\.\/icon\.png"/);
    // The old cloud outline is gone.
    expect(empty).not.toMatch(/M20 46c-6 0-10-4-10-9/);
  });
});
