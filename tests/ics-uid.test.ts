import { describe, it, expect } from "vitest";
import { buildIcsWithReport, eventUid } from "../src/core/ics";

/**
 * UID uniqueness.
 *
 * A UID identifies one event across regenerations, which is what stops a
 * re-import from duplicating everything. But two genuinely different events on
 * the same day with the same title must not collide — a calendar client treats
 * a repeated UID as the same event and silently drops one.
 */

describe("uid stability vs collision", () => {
  it("is stable for the same title and date", () => {
    expect(eventUid("软件工程", "2026-11-05")).toBe(eventUid("软件工程", "2026-11-05"));
  });

  it("differs for different dates", () => {
    expect(eventUid("软件工程", "2026-11-05")).not.toBe(eventUid("软件工程", "2026-11-06"));
  });

  it("differs for different titles", () => {
    expect(eventUid("软件工程", "2026-11-05")).not.toBe(eventUid("数据库", "2026-11-05"));
  });

  it("has a domain suffix so it does not clash with other producers", () => {
    expect(eventUid("x", "2026-11-05")).toMatch(/@unix\.local$/);
  });

  it("differs for the same title and date at different times", () => {
    const morning = eventUid("小组会议", "2026-11-05", "09:00");
    const afternoon = eventUid("小组会议", "2026-11-05", "14:00");
    expect(morning).not.toBe(afternoon);
  });

  it("still collides for a true duplicate (same title, date and time)", () => {
    // Deliberate: re-generating the same event must not create a second one.
    expect(eventUid("小组会议", "2026-11-05", "09:00")).toBe(
      eventUid("小组会议", "2026-11-05", "09:00"),
    );
  });

  it("keeps all-day events stable without a time", () => {
    expect(eventUid("校运会", "2026-11-05")).toBe(eventUid("校运会", "2026-11-05"));
    expect(eventUid("校运会", "2026-11-05")).not.toBe(eventUid("校运会", "2026-11-05", "08:00"));
  });
});

describe("duplicate handling in a document", () => {
  it("emits both events even when their uids collide", () => {
    const { ics } = buildIcsWithReport([
      { uid: "same", summary: "会议 A", date: "2026-11-05", start: "09:00" },
      { uid: "same", summary: "会议 B", date: "2026-11-05", start: "14:00" },
    ]);
    // Both are written; the calendar client decides which one wins.
    expect((ics.match(/BEGIN:VEVENT/g) ?? []).length).toBe(2);
  });
});
