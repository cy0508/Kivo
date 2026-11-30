import { describe, it, expect } from "vitest";
import { fuzzyMatch, rankCommands } from "../src/core/commandSearch";

describe("fuzzyMatch", () => {
  it("matches an exact substring with a high score", () => {
    const r = fuzzyMatch("主题", "切换主题");
    expect(r).not.toBeNull();
    expect(r!.score).toBeGreaterThan(900);
    expect(r!.indices).toEqual([2, 3]);
  });

  it("returns null when a character is missing", () => {
    expect(fuzzyMatch("xyz", "切换主题")).toBeNull();
  });

  it("matches a scattered subsequence", () => {
    // 切…换…主…题 in order, skipping 换's neighbours
    const r = fuzzyMatch("切主", "切换主题");
    expect(r).not.toBeNull();
    expect(r!.indices).toEqual([0, 2]);
  });

  it("does not match characters out of order", () => {
    expect(fuzzyMatch("题主", "切换主题")).toBeNull();
  });

  it("scores a prefix match above a mid-string match", () => {
    const prefix = fuzzyMatch("新建", "新建任务")!;
    const middle = fuzzyMatch("新建", "点击新建任务")!;
    expect(prefix.score).toBeGreaterThan(middle.score);
  });

  it("is case-insensitive for latin text", () => {
    expect(fuzzyMatch("SET", "Settings")).not.toBeNull();
  });

  it("returns an empty match for an empty query", () => {
    const r = fuzzyMatch("", "anything");
    expect(r).toEqual({ score: 0, indices: [] });
  });

  it("prefers consecutive characters over scattered ones", () => {
    const consecutive = fuzzyMatch("abc", "abcdef")!;
    const scattered = fuzzyMatch("abc", "a-b-c-d-e-f")!;
    expect(consecutive.score).toBeGreaterThan(scattered.score);
  });
});

describe("rankCommands", () => {
  const items = [
    { id: "a", label: "新建任务" },
    { id: "b", label: "切换主题" },
    { id: "c", label: "打开设置" },
    { id: "d", label: "导出日历", keywords: ["ics", "calendar"] },
  ];

  it("filters out non-matches", () => {
    const r = rankCommands("主题", items);
    expect(r.map((x) => x.id)).toEqual(["b"]);
  });

  it("returns everything for an empty query in the original order", () => {
    expect(rankCommands("", items).map((x) => x.id)).toEqual(["a", "b", "c", "d"]);
  });

  it("matches a keyword", () => {
    const r = rankCommands("ics", items);
    expect(r.map((x) => x.id)).toContain("d");
  });

  it("ranks a label hit above a keyword hit", () => {
    const withBoth = [
      { id: "label", label: "ics 导出" },
      { id: "keyword", label: "导出日历", keywords: ["ics"] },
    ];
    expect(rankCommands("ics", withBoth)[0]!.id).toBe("label");
  });

  it("is stable for equal scores", () => {
    const flat = [
      { id: "1", label: "abc" },
      { id: "2", label: "abc" },
      { id: "3", label: "abc" },
    ];
    expect(rankCommands("abc", flat).map((x) => x.id)).toEqual(["1", "2", "3"]);
  });

  it("attaches match indices for highlighting", () => {
    const r = rankCommands("主题", items);
    expect(r[0]!.indices).toEqual([2, 3]);
  });
});
