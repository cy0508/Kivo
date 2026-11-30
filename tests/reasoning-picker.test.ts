import { describe, expect, it } from "vitest";
import { DEFAULT_REASONING_LEVEL, normalizeReasoningLevel } from "../src/core/sessionTypes";
import { createReasoningDropPath, REASONING_PICKER_LEVELS } from "../src/renderer/src/reasoningDrop";

describe("reasoning level choices", () => {
  it("exposes Codex-style levels and defaults to low", () => {
    expect(REASONING_PICKER_LEVELS.map((level) => level.value)).toEqual(["minimal", "low", "medium", "high", "xhigh"]);
    expect(DEFAULT_REASONING_LEVEL).toBe("low");
    expect(normalizeReasoningLevel("off")).toBe("low");
    expect(normalizeReasoningLevel("max")).toBe("xhigh");
  });
});

describe("reasoning picker plinko path", () => {
  it("creates a route ending at each of the five reasoning levels", () => {
    for (let level = 0; level < 5; level += 1) {
      const path = createReasoningDropPath(level, () => 0.5);
      const expectedStop = ((level + 0.5) / 5) * 100;

      expect(path[0]).toEqual({ left: "50%", top: "2%" });
      expect(path.at(-1)).toEqual({ left: `${expectedStop.toFixed(3)}%`, top: "89%" });
      expect(path).toHaveLength(10);
    }
  });

  it("clamps out-of-range targets and keeps each peg bounce within the board", () => {
    const path = createReasoningDropPath(99, () => 0);
    const finalPoint = path.at(-1)!;

    expect(finalPoint).toEqual({ left: "90.000%", top: "89%" });
    for (const point of path) {
      expect(Number.parseFloat(point.left)).toBeGreaterThanOrEqual(0);
      expect(Number.parseFloat(point.left)).toBeLessThanOrEqual(100);
    }
  });
});
