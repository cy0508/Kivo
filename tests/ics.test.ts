import { describe, it, expect } from "vitest";
import { buildIcs, buildIcsWithReport, eventUid, type IcsEvent } from "../src/core/ics";

const ev = (over: Partial<IcsEvent> = {}): IcsEvent => ({
  uid: "abc@unix.local",
  summary: "软件工程 期末答辩",
  date: "2026-11-05",
  start: "08:00",
  end: "09:40",
  location: "实验楼 A302",
  ...over,
});

describe("buildIcs", () => {
  it("emits a complete VCALENDAR envelope", () => {
    const out = buildIcs([ev()], new Date("2026-10-20T00:00:00Z"));
    expect(out.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(out.trimEnd().endsWith("END:VCALENDAR")).toBe(true);
    expect(out).toContain("VERSION:2.0");
    expect(out).toContain("PRODID:-//Kivo//Schedule//CN");
  });

  it("uses CRLF line endings throughout", () => {
    const out = buildIcs([ev()]);
    expect(out.split("\r\n").length).toBeGreaterThan(5);
    expect(/[^\r]\n/.test(out)).toBe(false);
  });

  it("writes timed events with the Shanghai timezone", () => {
    const out = buildIcs([ev()]);
    expect(out).toContain("DTSTART;TZID=Asia/Shanghai:20261105T080000");
    expect(out).toContain("DTEND;TZID=Asia/Shanghai:20261105T094000");
  });

  it("writes all-day events with VALUE=DATE", () => {
    const out = buildIcs([ev({ start: undefined, end: undefined })]);
    expect(out).toContain("DTSTART;VALUE=DATE:20261105");
    expect(out).not.toContain("TZID=Asia/Shanghai");
  });

  it("folds long lines at 75 octets and keeps UTF-8 intact", () => {
    const long = "很长的中文标题".repeat(12);
    const out = buildIcs([ev({ summary: long })]);
    for (const line of out.split("\r\n")) {
      expect(Buffer.byteLength(line, "utf8")).toBeLessThanOrEqual(75);
    }
    const unfolded = out.replace(/\r\n /g, "");
    expect(unfolded).toContain(long);
  });

  it("escapes commas semicolons and newlines in text", () => {
    const out = buildIcs([ev({ summary: "A, B; C\nD" })]);
    expect(out).toContain("SUMMARY:A\\, B\\; C\\nD");
  });

  it("keeps UIDs stable for the same event", () => {
    const a = eventUid("软件工程", "2026-11-05");
    const b = eventUid("软件工程", "2026-11-05");
    const c = eventUid("数据库", "2026-11-05");
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });

  it("emits multiple events in order", () => {
    const out = buildIcs([ev({ uid: "1", summary: "第一" }), ev({ uid: "2", summary: "第二" })]);
    expect(out.indexOf("第一")).toBeLessThan(out.indexOf("第二"));
    expect((out.match(/BEGIN:VEVENT/g) ?? []).length).toBe(2);
  });
});
describe("date validation", () => {
  it("skips an impossible date instead of emitting it", () => {
    const out = buildIcs([{ uid: "u", summary: "坏日期", date: "2026-13-45" }]);
    expect(out).not.toContain("20261345");
    expect(out).not.toContain("坏日期");
    expect(out).toContain("BEGIN:VCALENDAR");
  });

  it("skips a date that does not exist in the calendar", () => {
    const out = buildIcs([{ uid: "u", summary: "二月三十", date: "2026-02-30" }]);
    expect(out).not.toContain("20260230");
    expect(out).not.toContain("二月三十");
  });

  it("accepts a leap day in a leap year", () => {
    const out = buildIcs([{ uid: "u", summary: "闰日", date: "2028-02-29" }]);
    expect(out).toContain("20280229");
  });

  it("rejects a leap day in a non-leap year", () => {
    const out = buildIcs([{ uid: "u", summary: "假闰日", date: "2027-02-29" }]);
    expect(out).not.toContain("20270229");
  });

  it("rejects a malformed date string", () => {
    const out = buildIcs([{ uid: "u", summary: "格式错", date: "2026/11/05" }]);
    expect(out).not.toContain("2026/11/05");
  });

  it("skips an invalid time but keeps the all-day event", () => {
    const out = buildIcs([{ uid: "u", summary: "时间错", date: "2026-11-05", start: "25:99" }]);
    expect(out).toContain("DTSTART;VALUE=DATE:20261105");
    expect(out).not.toContain("25:99");
  });

  it("reports skipped events so the caller can surface them", () => {
    const result = buildIcsWithReport([
      { uid: "a", summary: "好的", date: "2026-11-05" },
      { uid: "b", summary: "坏的", date: "2026-13-45" },
    ]);
    expect(result.ics).toContain("好的");
    expect(result.skipped).toHaveLength(1);
    expect(result.skipped[0]!.event.summary).toBe("坏的");
    expect(result.skipped[0]!.reason).toBe("invalid-date");
  });

  it("keeps the surviving events in order", () => {
    const result = buildIcsWithReport([
      { uid: "a", summary: "第一", date: "2026-11-01" },
      { uid: "b", summary: "坏", date: "bad" },
      { uid: "c", summary: "第二", date: "2026-11-03" },
    ]);
    expect(result.ics.indexOf("第一")).toBeLessThan(result.ics.indexOf("第二"));
    expect(result.skipped).toHaveLength(1);
  });
});
