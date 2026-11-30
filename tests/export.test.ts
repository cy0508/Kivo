import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildIcsWithReport, eventUid } from "../src/core/ics";

let tmp: string;
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "unix-export-"));
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe("calendar export payload", () => {
  it("assigns a stable uid per event and writes a readable file", () => {
    const events = [
      { summary: "软件工程 期末答辩", date: "2026-11-05", start: "08:00", end: "09:40" },
      { summary: "数据库 实验", date: "2026-11-06", start: "14:00" },
    ].map((e) => ({ ...e, uid: eventUid(e.summary, e.date) }));

    const { ics, skipped } = buildIcsWithReport(events);
    expect(skipped).toHaveLength(0);

    const target = path.join(tmp, "out.ics");
    fs.writeFileSync(target, ics, "utf8");
    const read = fs.readFileSync(target, "utf8");

    expect((read.match(/BEGIN:VEVENT/g) ?? []).length).toBe(2);
    expect(read).toContain("SUMMARY:软件工程 期末答辩");
    expect(read).toContain("DTSTART;TZID=Asia/Shanghai:20261105T080000");
  });

  it("reports the skipped events so the UI can warn", () => {
    const events = [
      { summary: "好的", date: "2026-11-05", uid: "a" },
      { summary: "坏的", date: "2026-13-01", uid: "b" },
    ];
    const { skipped } = buildIcsWithReport(events);
    expect(skipped).toHaveLength(1);
    expect(skipped[0]!.event.summary).toBe("坏的");
    expect(skipped[0]!.reason).toBe("invalid-date");
  });

  it("keeps an event with a bad time as an all-day entry instead of losing it", () => {
    const { ics, skipped } = buildIcsWithReport([
      { summary: "时间错但日期对", date: "2026-11-05", start: "99:99", uid: "c" },
    ]);
    expect(ics).toContain("DTSTART;VALUE=DATE:20261105");
    expect(ics).toContain("时间错但日期对");
    expect(skipped[0]!.reason).toBe("invalid-time");
  });
});
