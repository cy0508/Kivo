import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

/**
 * Scroll-time layout cost.
 *
 * Measured on a 120-message transcript: rendering is 61 ms, reading 60 anchors'
 * offsetTop is 1.3 ms, and 60 getBoundingClientRect calls are 0.1 ms. The expensive
 * thing is not the reads — it is calling them on every scroll frame, which forces a
 * synchronous layout each time.
 *
 * This pins the shape rather than the timing: timing tests on a build machine are
 * flaky, and the property that matters is "we do not measure layout per frame".
 */

const ROOT = path.resolve(__dirname, "..");
const app = fs.readFileSync(path.join(ROOT, "src/renderer/src/App.tsx"), "utf8");

describe("minimap tracking", () => {
  it("derives the active anchor from offsets, not per-row rects", () => {
    // offsetTop is a layout-independent read; getBoundingClientRect forces layout.
    const block = app.slice(app.indexOf("Which prompt is nearest"), app.indexOf("function jumpToBottom"));
    expect(block).toContain("offsetTop");
    expect(block).not.toContain("getBoundingClientRect");
  });

  it("debounces the scroll handler", () => {
    // Updating during the scroll is what made it expensive, and the highlight only
    // has to be right once the user stops.
    const block = app.slice(app.indexOf("Which prompt is nearest"), app.indexOf("function jumpToBottom"));
    expect(block).toContain("setTimeout(update");
    expect(block).toContain("clearTimeout");
  });

  it("does not attach a scroll listener per message", () => {
    // A listener per row would grow with the transcript.
    const count = (app.match(/addEventListener\("scroll"/g) ?? []).length;
    expect(count).toBeLessThanOrEqual(2);
  });
});
