import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { SessionStore } from "../src/core/session";

/**
 * List ordering must be deterministic.
 *
 * Sessions created in the same second share an updatedAt. Without a tiebreaker
 * the order depends on readdir, which differs between filesystems and between
 * runs — so the sidebar reshuffles for no reason and a screenshot is not
 * reproducible.
 *
 * Note on timestamps: appending rewrites updatedAt to the real current time, so
 * fixtures must use *past* timestamps. A future fixture date would make a
 * touched session look older than untouched ones, which is correct behaviour but
 * a misleading test.
 */

let tmp: string;
let dir: string;
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "unix-stab-"));
  dir = path.join(tmp, "s");
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

const PAST = "2020-01-01T00:00:00.000Z";

function write(id: string, title: string, updatedAt: string) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, id + ".jsonl"),
    JSON.stringify({ kind: "header", id, agentId: "files", workspace: "w", title, createdAt: updatedAt, updatedAt }) + "\n",
  );
}

describe("list ordering", () => {
  it("is stable across repeated calls with identical timestamps", () => {
    for (let i = 0; i < 8; i++) write(`s${i}`, `t${i}`, PAST);
    const store = new SessionStore(dir);
    const first = store.list().map((s) => s.id);
    for (let i = 0; i < 5; i++) {
      expect(store.list().map((s) => s.id)).toEqual(first);
    }
  });

  it("falls back to id order when timestamps tie", () => {
    write("c", "C", PAST);
    write("a", "A", PAST);
    write("b", "B", PAST);
    const store = new SessionStore(dir);
    expect(store.list().map((s) => s.id)).toEqual(["a", "b", "c"]);
  });

  it("still puts a newer session first regardless of id", () => {
    write("a-old", "旧", "2020-01-01T00:00:00.000Z");
    write("z-new", "新", "2020-06-01T00:00:00.000Z");
    const store = new SessionStore(dir);
    expect(store.list()[0]!.id).toBe("z-new");
  });

  it("moves a touched session to the top", () => {
    for (let i = 0; i < 5; i++) write(`x${i}`, `t${i}`, PAST);
    const store = new SessionStore(dir);
    expect(store.list().map((s) => s.id)).toEqual(["x0", "x1", "x2", "x3", "x4"]);

    // Appending stamps the real current time, so x0 becomes newest.
    store.append("x0", { role: "user", text: "hi" });
    expect(store.list()[0]!.id).toBe("x0");
  });

  it("keeps id order for the untouched sessions", () => {
    for (let i = 0; i < 5; i++) write(`y${i}`, `t${i}`, PAST);
    const store = new SessionStore(dir);
    store.list();
    store.append("y2", { role: "user", text: "hi" });
    const ids = store.list().map((s) => s.id);
    expect(ids[0]).toBe("y2");
    expect(ids.slice(1)).toEqual(["y0", "y1", "y3", "y4"]);
  });

  it("reorders immediately without waiting for the disk write", () => {
    // Two appends in the same second: the header flush is throttled, but the
    // in-memory order must still be correct, or the sidebar lags behind.
    write("first", "一", PAST);
    write("second", "二", PAST);
    const store = new SessionStore(dir);
    store.append("first", { role: "user", text: "a" });
    store.append("second", { role: "user", text: "b" });
    expect(store.list()[0]!.id).toBe("second");
  });

  it("reorders two sends that land in the same millisecond", () => {
    // The previous test depends on the two appends falling in different
    // milliseconds — true on a fast local disk, false on a busy CI runner. Pin
    // the clock so the tie case is always exercised: the touch stamp has to be
    // strictly increasing, otherwise list() tie-breaks on id and the older
    // conversation stays on top.
    write("first", "一", PAST);
    write("second", "二", PAST);
    const store = new SessionStore(dir);
    const frozen = Date.parse("2026-01-01T00:00:00.000Z");
    const now = vi.spyOn(Date, "now").mockReturnValue(frozen);
    try {
      store.append("first", { role: "user", text: "a" });
      store.append("second", { role: "user", text: "b" });
      expect(store.list().map((s) => s.id)).toEqual(["second", "first"]);
    } finally {
      now.mockRestore();
    }
  });
});
