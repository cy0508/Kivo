import { describe, it, expect } from "vitest";
import { filterSessions } from "../src/core/sessionFilter";
import type { SessionMeta } from "../src/core/sessionTypes";

const meta = (id: string, title: string, agentId = "files", workspace = "D:/w"): SessionMeta => ({
  id, agentId, workspace, title,
  createdAt: "2026-11-01T00:00:00Z",
  updatedAt: "2026-11-05T00:00:00Z",
});

const items = [
  meta("1", "整理下载目录"),
  meta("2", "课表转日历", "schedule"),
  meta("3", "去 AI 味润色", "humanize"),
  meta("4", "绘图导出", "figure", "D:/课程/信号与系统"),
];

describe("filterSessions", () => {
  it("returns everything for an empty query in original order", () => {
    expect(filterSessions(items, "").map((s) => s.id)).toEqual(["1", "2", "3", "4"]);
    expect(filterSessions(items, "   ").map((s) => s.id)).toEqual(["1", "2", "3", "4"]);
  });

  it("matches a title substring", () => {
    expect(filterSessions(items, "下载").map((s) => s.id)).toEqual(["1"]);
  });

  it("matches by agent id", () => {
    expect(filterSessions(items, "schedule").map((s) => s.id)).toEqual(["2"]);
  });

  it("matches by workspace path", () => {
    expect(filterSessions(items, "信号").map((s) => s.id)).toEqual(["4"]);
  });

  it("prefers a title match over an agent match", () => {
    const both = [
      meta("title", "figure 绘图", "files"),
      meta("agent", "随便", "figure"),
    ];
    expect(filterSessions(both, "figure")[0]!.id).toBe("title");
  });

  it("returns nothing when no field matches", () => {
    expect(filterSessions(items, "zzzzz")).toEqual([]);
  });

  it("is stable for equal scores", () => {
    const same = [meta("a", "同名"), meta("b", "同名"), meta("c", "同名")];
    expect(filterSessions(same, "同名").map((s) => s.id)).toEqual(["a", "b", "c"]);
  });
});
