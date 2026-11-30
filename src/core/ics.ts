/**
 * Minimal RFC 5545 writer.
 *
 * Deliberately small: it covers what the schedule agent emits (timed and
 * all-day events, Asia/Shanghai wall-clock times, stable UIDs) and nothing else.
 *
 * Two things it refuses to do, because a calendar file that half-works is worse
 * than one that reports its own gaps:
 *
 *   - emit an impossible date (`2026-13-45`) — calendar clients reject the whole
 *     document, not just the bad event;
 *   - silently drop an event — every skip is reported through
 *     {@link buildIcsWithReport} so the caller can surface it.
 *
 * Folding is measured in UTF-8 octets, not characters, because the spec limits
 * octets — a Chinese summary or an emoji would otherwise overflow silently.
 */

export type IcsEvent = {
  uid: string;
  summary: string;
  /** YYYY-MM-DD */
  date: string;
  /** HH:MM, omit for an all-day event */
  start?: string;
  end?: string;
  location?: string;
  description?: string;
};

export type SkippedEvent = {
  event: IcsEvent;
  reason: "invalid-date" | "invalid-time";
};

export type IcsResult = {
  ics: string;
  skipped: SkippedEvent[];
};

const TZID = "Asia/Shanghai";
const CRLF = "\r\n";
const MAX_OCTETS = 75;

/** Fold one content line to 75 octets per physical line. */
function foldLine(line: string): string {
  const bytes = Buffer.from(line, "utf8");
  if (bytes.length <= MAX_OCTETS) return line;

  const out: string[] = [];
  let cursor = 0;
  let first = true;

  while (cursor < bytes.length) {
    // Continuation lines lose one octet to the leading space.
    const budget = first ? MAX_OCTETS : MAX_OCTETS - 1;
    let take = Math.min(budget, bytes.length - cursor);

    // Never split a multi-byte character: back off to a boundary.
    while (take > 0 && (bytes[cursor + take] ?? 0) >= 0x80 && (bytes[cursor + take] ?? 0) < 0xc0) {
      take--;
    }
    if (take === 0) take = Math.min(budget, bytes.length - cursor);

    const chunk = bytes.subarray(cursor, cursor + take).toString("utf8");
    out.push(first ? chunk : " " + chunk);
    cursor += take;
    first = false;
  }
  return out.join(CRLF);
}

function escapeText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

/** True only for a real calendar day: correct shape, month 1-12, day in range. */
export function isValidDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12) return false;
  if (day < 1) return false;
  // Day 0 of the next month is the last day of this one, which handles leap years.
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return day <= daysInMonth;
}

/** True only for a 24-hour clock time. */
export function isValidTime(value: string): boolean {
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  if (!match) return false;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  return hours >= 0 && hours <= 23 && minutes >= 0 && minutes <= 59;
}

function compactDate(date: string): string {
  return date.replace(/-/g, "");
}

function compactTime(date: string, time: string): string {
  return `${compactDate(date)}T${time.replace(":", "")}00`;
}

/** Build a document and report which events were dropped, and why. */
export function buildIcsWithReport(events: readonly IcsEvent[], now = new Date()): IcsResult {
  const stamp = now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Kivo//Schedule//CN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
  ];
  const skipped: SkippedEvent[] = [];

  for (const event of events) {
    if (!isValidDate(event.date)) {
      skipped.push({ event, reason: "invalid-date" });
      continue;
    }

    const timed = Boolean(event.start);
    if (timed && !isValidTime(event.start!)) {
      // Keep the event rather than losing it: an all-day entry is still useful
      // and is never wrong, whereas a bogus time would corrupt the import.
      skipped.push({ event, reason: "invalid-time" });
      lines.push(...renderEvent(event, stamp, false));
      continue;
    }

    lines.push(...renderEvent(event, stamp, timed));
  }

  lines.push("END:VCALENDAR");
  return { ics: lines.map(foldLine).join(CRLF) + CRLF, skipped };
}

function renderEvent(event: IcsEvent, stamp: string, timed: boolean): string[] {
  const lines = ["BEGIN:VEVENT", `UID:${event.uid}`, `DTSTAMP:${stamp}`];

  if (timed && event.start) {
    lines.push(`DTSTART;TZID=${TZID}:${compactTime(event.date, event.start)}`);
    if (event.end && isValidTime(event.end)) {
      lines.push(`DTEND;TZID=${TZID}:${compactTime(event.date, event.end)}`);
    }
  } else {
    lines.push(`DTSTART;VALUE=DATE:${compactDate(event.date)}`);
  }

  lines.push(`SUMMARY:${escapeText(event.summary)}`);
  if (event.location) lines.push(`LOCATION:${escapeText(event.location)}`);
  if (event.description) lines.push(`DESCRIPTION:${escapeText(event.description)}`);
  lines.push("END:VEVENT");
  return lines;
}

/** Convenience wrapper when the caller does not care about the skip report. */
export function buildIcs(events: readonly IcsEvent[], now = new Date()): string {
  return buildIcsWithReport(events, now).ics;
}

/**
 * Stable UID so regenerating the same event does not duplicate it.
 *
 * The start time is part of the identity on purpose: a student with two
 * "小组会议" on the same day at 09:00 and 14:00 has two events, and a UID that
 * ignored the time would make the calendar client drop one of them as a
 * duplicate. Omitting the time for all-day events keeps those stable too.
 */
export function eventUid(summary: string, date: string, start?: string): string {
  let hash = 2166136261;
  const input = start ? `${summary}|${date}|${start}` : `${summary}|${date}`;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `${(hash >>> 0).toString(16)}@unix.local`;
}