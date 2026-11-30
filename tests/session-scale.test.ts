import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { SessionStore } from "../src/core/session";

/**
 * List performance at scale.
 *
 * A student accumulates sessions over a term. Listing must stay fast enough that
 * opening the app does not feel sluggish, and a single unreadable file must not
 * make the whole list fail.
 */

let tmp: string;
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "unix-scale-"));
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe("many sessions", () => {
  it("lists 300 sessions quickly", () => {
    const store = new SessionStore(path.join(tmp, "s"));
    for (let i = 0; i < 300; i++) {
      const meta = store.create("files", tmp, `会话 ${i}`);
      store.append(meta.id, { role: "user", text: "hi" });
    }

    const started = Date.now();
    const list = store.list();
    const elapsed = Date.now() - started;

    expect(list).toHaveLength(300);
    expect(elapsed).toBeLessThan(3000);
  }, 60_000);

  it("returns newest first", () => {
    const store = new SessionStore(path.join(tmp, "s2"));
    const first = store.create("files", tmp, "旧");
    // Force a different second so the ordering is observable.
    const file = path.join(tmp, "s2", first.id + ".jsonl");
    const raw = JSON.parse(fs.readFileSync(file, "utf8").split("\n")[0]!);
    raw.updatedAt = "2020-01-01T00:00:00.000Z";
    fs.writeFileSync(file, JSON.stringify(raw) + "\n");

    store.create("files", tmp, "新");
    expect(store.list()[0]!.title).toBe("新");
  });

  it("skips an unreadable session file instead of failing the list", () => {
    const store = new SessionStore(path.join(tmp, "s3"));
    store.create("files", tmp, "好");
    fs.writeFileSync(path.join(tmp, "s3", "broken.jsonl"), "not json\n");

    const list = store.list();
    expect(list).toHaveLength(1);
    expect(list[0]!.title).toBe("好");
  });

  it("skips a file with a valid json line but no header kind", () => {
    const store = new SessionStore(path.join(tmp, "s4"));
    store.create("files", tmp, "好");
    fs.writeFileSync(path.join(tmp, "s4", "odd.jsonl"), JSON.stringify({ hello: 1 }) + "\n");
    expect(store.list()).toHaveLength(1);
  });
});
