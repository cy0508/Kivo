import { describe, it, expect } from "vitest";
import { buildIcsWithReport, isValidDate, isValidTime } from "../src/core/ics";

/**
 * Time semantics.
 *
 * The schedule agent writes Asia/Shanghai wall-clock times. A calendar client
 * interprets DTSTART;TZID as local time in that zone, so the writer must never
 * convert — a 08:00 class stays 08:00. These tests pin that and the edge cases
 * around midnight.
 */

describe("wall clock is never converted", () => {
  it("writes 08:00 as 080000 regardless of the host timezone", () => {
    const { ics } = buildIcsWithReport([
      { uid: "a", summary: "早课", date: "2026-11-05", start: "08:00", end: "09:40" },
    ]);
    expect(ics).toContain("DTSTART;TZID=Asia/Shanghai:20261105T080000");
    expect(ics).toContain("DTEND;TZID=Asia/Shanghai:20261105T094000");
  });

  it("accepts 00:00 and 23:59", () => {
    expect(isValidTime("00:00")).toBe(true);
    expect(isValidTime("23:59")).toBe(true);
  });

  it("rejects 24:00 and 23:60", () => {
    expect(isValidTime("24:00")).toBe(false);
    expect(isValidTime("23:60")).toBe(false);
  });

  it("keeps an event that starts at midnight", () => {
    const { ics, skipped } = buildIcsWithReport([
      { uid: "m", summary: "午夜", date: "2026-11-05", start: "00:00", end: "01:00" },
    ]);
    expect(skipped).toHaveLength(0);
    expect(ics).toContain("T000000");
  });
});

describe("date boundaries", () => {
  it("accepts the first and last day of a year", () => {
    expect(isValidDate("2026-01-01")).toBe(true);
    expect(isValidDate("2026-12-31")).toBe(true);
  });

  it("rejects month 00 and day 00", () => {
    expect(isValidDate("2026-00-10")).toBe(false);
    expect(isValidDate("2026-01-00")).toBe(false);
  });

  it("accepts 30-day and 31-day months correctly", () => {
    expect(isValidDate("2026-04-30")).toBe(true);
    expect(isValidDate("2026-04-31")).toBe(false);
    expect(isValidDate("2026-01-31")).toBe(true);
  });

  it("rejects a non-padded date", () => {
    expect(isValidDate("2026-1-5")).toBe(false);
  });

  it("rejects a date with time attached", () => {
    expect(isValidDate("2026-11-05T08:00")).toBe(false);
  });
});

describe("missing end time", () => {
  it("emits DTSTART without DTEND rather than inventing a duration", () => {
    const { ics } = buildIcsWithReport([
      { uid: "n", summary: "只有开始", date: "2026-11-05", start: "14:00" },
    ]);
    expect(ics).toContain("DTSTART;TZID=Asia/Shanghai:20261105T140000");
    expect(ics).not.toContain("DTEND");
  });

  it("drops an invalid end time but keeps the start", () => {
    const { ics } = buildIcsWithReport([
      { uid: "o", summary: "结束时间错", date: "2026-11-05", start: "14:00", end: "99:99" },
    ]);
    expect(ics).toContain("DTSTART;TZID=Asia/Shanghai:20261105T140000");
    expect(ics).not.toContain("DTEND");
  });
});
