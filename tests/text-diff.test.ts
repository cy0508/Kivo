import { describe, it, expect } from "vitest";
import { compactDiff, diffLines, diffStats } from "../src/core/textDiff";

describe("line diff", () => {
  it("marks a replaced line as one removal and one addition", () => {
    const lines = diffLines("甲\n乙\n丙", "甲\n乙改\n丙");
    expect(diffStats(lines)).toEqual({ added: 1, removed: 1 });
    expect(lines.map((l) => `${l.kind}:${l.text}`)).toEqual([
      "context:甲",
      "remove:乙",
      "add:乙改",
      "context:丙",
    ]);
  });

  it("handles pure insertions and pure deletions", () => {
    expect(diffStats(diffLines("甲\n丙", "甲\n乙\n丙"))).toEqual({ added: 1, removed: 0 });
    expect(diffStats(diffLines("甲\n乙\n丙", "甲\n丙"))).toEqual({ added: 0, removed: 1 });
  });

  it("treats identical text as no change", () => {
    expect(diffStats(diffLines("同样的内容", "同样的内容"))).toEqual({ added: 0, removed: 0 });
  });

  it("normalises CRLF so a Windows file does not read as fully rewritten", () => {
    const lines = diffLines("甲\r\n乙\r\n", "甲\n乙\n");
    expect(diffStats(lines)).toEqual({ added: 0, removed: 0 });
  });

  it("compacts distant unchanged runs into an ellipsis", () => {
    const before = Array.from({ length: 40 }, (_, i) => `第 ${i} 行`).join("\n");
    const after = before.replace("第 20 行", "第 20 行（已改）");
    const compact = compactDiff(diffLines(before, after));

    expect(compact.length).toBeLessThan(12);
    expect(compact.some((l) => l.text.startsWith("… 省略"))).toBe(true);
    expect(compact.filter((l) => l.kind === "add")).toHaveLength(1);
    expect(compact.filter((l) => l.kind === "remove")).toHaveLength(1);
  });

  it("falls back to a block replacement for huge inputs", () => {
    const before = Array.from({ length: 500 }, (_, i) => `a${i}`).join("\n");
    const after = Array.from({ length: 500 }, (_, i) => `b${i}`).join("\n");
    const lines = diffLines(before, after);
    expect(lines).toHaveLength(1000);
    expect(lines[0]!.kind).toBe("remove");
    expect(lines[500]!.kind).toBe("add");
  });
});
