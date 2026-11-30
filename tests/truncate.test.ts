import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { SessionStore } from "../src/core/session";

let tmp: string;
let store: SessionStore;
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "unix-trunc-"));
  store = new SessionStore(path.join(tmp, "s"));
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

function seed(): string {
  const meta = store.create("files", tmp, "标题");
  store.append(meta.id, { role: "user", text: "u1" });
  store.append(meta.id, { role: "assistant", text: "a1" });
  store.append(meta.id, { role: "user", text: "u2" });
  store.append(meta.id, { role: "assistant", text: "a2" });
  return meta.id;
}

describe("truncate", () => {
  it("drops trailing messages beyond the keep count", () => {
    const id = seed();
    store.truncate(id, 3);
    expect(store.messages(id).map((m) => m.text)).toEqual(["u1", "a1", "u2"]);
  });

  it("keeps the header intact and the file parseable", () => {
    const id = seed();
    store.truncate(id, 1);
    const raw = fs.readFileSync(path.join(tmp, "s", id + ".jsonl"), "utf8");
    const lines = raw.split("\n").filter(Boolean);
    expect(() => JSON.parse(lines[0]!)).not.toThrow();
    expect(JSON.parse(lines[0]!).title).toBe("标题");
    for (const line of lines) expect(() => JSON.parse(line)).not.toThrow();
  });

  it("is a no-op when keep equals the message count", () => {
    const id = seed();
    store.truncate(id, 4);
    expect(store.messages(id)).toHaveLength(4);
  });

  it("can empty the transcript while keeping the session", () => {
    const id = seed();
    store.truncate(id, 0);
    expect(store.messages(id)).toHaveLength(0);
    expect(store.list()).toHaveLength(1);
  });

  it("ignores a negative keep", () => {
    const id = seed();
    store.truncate(id, -5);
    expect(store.messages(id)).toHaveLength(4);
  });

  it("ignores a missing session", () => {
    expect(() => store.truncate("does-not-exist", 2)).not.toThrow();
  });
});
