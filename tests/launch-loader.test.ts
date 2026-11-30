import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
// The Node test tsconfig leaves JSX disabled; Vitest's renderer transform handles TSX.
// @ts-expect-error TS6142: this runtime test intentionally renders a TSX component.
import LaunchScreen from "../src/renderer/src/Skeleton";

const root = path.resolve(__dirname, "../src/renderer/src");
const read = (name: string) => fs.readFileSync(path.join(root, name), "utf8");

describe("startup loader", () => {
  const loader = read("LoaderMorphing.tsx");
  const launch = read("Skeleton.tsx");
  const css = read("layout.css");

  it("uses the original mark and places a dark morphing loader directly below it", () => {
    expect(loader).toContain('color = "currentColor"');
    expect(launch).toMatch(/src="\.\/icon\.png"/);
    expect(launch).toContain("<LoaderMorphing");
    expect(launch).toContain('role="status"');
    expect(launch).toContain('aria-live="polite"');
    expect(css).toMatch(/\.launch-loader\s*\{[^}]*color:\s*var\(--ds-text-primary\)/s);
    expect(launch.indexOf('className="launch-mark"')).toBeLessThan(launch.indexOf('className="launch-loader"'));
    expect(launch.indexOf('className="launch-loader"')).toBeLessThan(launch.indexOf('className="launch-name"'));
  });

  it("respects reduced motion and keeps a stable shape", () => {
    // The loader used to be driven by motion/react's useReducedMotion(). It is
    // now a CSS keyframes animation, so the guarantee moved from the component
    // to the stylesheet: under prefers-reduced-motion the animation must be
    // cancelled outright (not merely shortened — shortening it collides with
    // the global * { animation-duration: 0.01ms } reset and makes the block
    // flicker faster, not slower) and the shape pinned to the keyframe start.
    //
    // `loader` holds the component source *including* its header comment, which
    // mentions the library it replaced. Strip comments so only real code counts.
    const loaderCode = loader.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    const morphCss = read("LoaderMorphing.css");
    expect(loaderCode).not.toContain("motion/react");
    expect(morphCss).toMatch(
      /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[^}]*\.loader-morphing\s*\{[^}]*animation:\s*none/s,
    );
    expect(morphCss).toMatch(
      /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[^}]*border-radius:\s*20%/s,
    );
    expect(css).not.toContain("gooey-loader");
  });

  it("keeps the loader below the product mark and the changing status below the name", () => {
    const markup = renderToStaticMarkup(createElement(LaunchScreen));
    const markIndex = markup.indexOf('class="launch-mark"');
    // LoaderMorphing prefixes its own class, so the attribute reads
    // class="loader-morphing launch-loader" — match the token, not the whole
    // attribute value.
    const loaderIndex = markup.indexOf("launch-loader");
    const nameIndex = markup.indexOf('class="launch-name"');
    const statusIndex = markup.indexOf("正在启动本地服务");

    expect(markup).toContain('class="launch-step-row" role="status"');
    expect(markIndex).toBeGreaterThanOrEqual(0);
    expect(loaderIndex).toBeGreaterThan(markIndex);
    expect(nameIndex).toBeGreaterThan(loaderIndex);
    expect(statusIndex).toBeGreaterThanOrEqual(0);
    expect(statusIndex).toBeGreaterThan(nameIndex);
    expect(launch).toContain("size={22}");
  });
});
