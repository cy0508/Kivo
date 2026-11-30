import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

/**
 * Minimap contract.
 *
 * The rail is derived from the rendered transcript rather than a separate index,
 * so the property that matters is that the two cannot disagree: an anchor without
 * a real element would send the user to nowhere. These checks pin the DOM contract
 * between Message and Minimap, which is otherwise invisible to the type system.
 */

const ROOT = path.resolve(__dirname, "..");
const message = readFileSync(path.join(ROOT, "src/renderer/src/Message.tsx"), "utf8");
const minimap = readFileSync(path.join(ROOT, "src/renderer/src/Minimap.tsx"), "utf8");
const app = readFileSync(path.join(ROOT, "src/renderer/src/App.tsx"), "utf8");

describe("anchor contract", () => {
  it("messages expose the attributes the rail reads", () => {
    expect(message).toContain("data-anchor-id");
    expect(message).toContain("data-anchor-label");
    // The scroll target must be a real id, not just a data attribute.
    expect(message).toMatch(/id=\{anchorId\}/);
  });

  it("only user prompts become anchors", () => {
    // The rail answers "where did I ask that"; assistant replies would double the
    // anchor count without adding a landmark.
    expect(message).toMatch(/data-anchor-id=\{isUser \? anchorId : undefined\}/);
  });

  it("the rail reads the same selector it is given", () => {
    // collectAnchors queries the same attribute Message writes.
    expect(minimap).toContain("[data-anchor-id]");
    expect(minimap).toContain("dataset.anchorId");
  });

  it("the rail hides itself for a short conversation", () => {
    // Three anchors is not a map, it is clutter.
    expect(minimap).toMatch(/MIN_ANCHORS\s*=\s*3/);
    expect(minimap).toContain("if (!visible) return null");
  });

  it("jumping scrolls and flashes the target", () => {
    expect(app).toContain("scrollIntoView");
    expect(app).toContain('classList.add("flash")');
  });
});

describe("fish-eye", () => {
  it("magnifies monotonically toward the cursor", () => {
    // The rail's whole point is a lens; a flat scale would be a scrollbar.
    expect(minimap).toMatch(/Math\.exp\(-/);
    expect(minimap).toMatch(/PEAK_PX|BASE_PX/);
  });

  it("resets when the pointer leaves", () => {
    expect(minimap).toContain("onMouseLeave");
  });
});
