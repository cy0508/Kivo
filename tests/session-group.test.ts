import { describe, it, expect } from "vitest";
import { groupSessions } from "../src/core/sessionGroups";
import type { SessionMeta } from "../src/core/sessionTypes";

function meta(id: string, updatedAt: string): SessionMeta {
  return { id, agentId: "files", workspace: "w", title: id, createdAt: updatedAt, updatedAt };
}

const NOW = new Date("2026-11-05T12:00:00");

describe("groupSessions", () => {
  it("puts today's sessions in the first group", () => {
    const groups = groupSessions([meta("a", "2026-11-05T09:00:00")], NOW);
    expect(groups[0]!.label).toBe("今天");
    expect(groups[0]!.sessions).toHaveLength(1);
  });

  it("puts this week's sessions in the middle group", () => {
    const groups = groupSessions([meta("b", "2026-11-02T09:00:00")], NOW);
    expect(groups[0]!.label).toBe("最近七天");
  });

  it("puts older sessions last", () => {
    const groups = groupSessions([meta("c", "2026-10-01T09:00:00")], NOW);
    expect(groups[0]!.label).toBe("更早");
  });

  it("drops empty groups", () => {
    const groups = groupSessions([meta("d", "2026-11-05T09:00:00")], NOW);
    expect(groups).toHaveLength(1);
  });

  it("orders groups newest first", () => {
    const groups = groupSessions(
      [
        meta("old", "2026-10-01T09:00:00"),
        meta("new", "2026-11-05T09:00:00"),
        meta("mid", "2026-11-02T09:00:00"),
      ],
      NOW,
    );
    expect(groups.map((g) => g.label)).toEqual(["今天", "最近七天", "更早"]);
  });

  it("treats an unparseable timestamp as older", () => {
    const groups = groupSessions([meta("bad", "not-a-date")], NOW);
    expect(groups[0]!.label).toBe("更早");
  });

  it("returns nothing for an empty list", () => {
    expect(groupSessions([], NOW)).toEqual([]);
  });
});