import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { SessionStore } from "../src/core/session";

/**
 * Two sends into the same session.
 *
 * The UI disables the button while streaming, but nothing stops a second IPC
 * call from arriving — a double-click before React re-renders, a second window,
 * or a scripted call. The transcript must not end up with interleaved or
 * duplicated turns.
 */

let tmp: string;
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "unix-cs-"));
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe("concurrent appends", () => {
  it("keeps every line parseable when two turns interleave", () => {
    const store = new SessionStore(path.join(tmp, "s"));
    const meta = store.create("files", tmp);

    // Simulate two concurrent turns writing to the same file.
    const a = Array.from({ length: 50 }, (_, i) => `a${i}`);
    const b = Array.from({ length: 50 }, (_, i) => `b${i}`);
    for (let i = 0; i < 50; i++) {
      store.append(meta.id, { role: "user", text: a[i]! });
      store.append(meta.id, { role: "assistant", text: b[i]! });
    }

    const file = path.join(tmp, "s", meta.id + ".jsonl");
    const lines = fs.readFileSync(file, "utf8").split("\n").filter(Boolean);
    for (const line of lines) {
      expect(() => JSON.parse(line), line.slice(0, 60)).not.toThrow();
    }
    expect(store.messages(meta.id)).toHaveLength(100);
  });

  it("never loses a message when appends race", async () => {
    const store = new SessionStore(path.join(tmp, "s2"));
    const meta = store.create("files", tmp);

    // appendFileSync is synchronous, so "racing" here means back-to-back calls
    // from different microtasks. Each must land.
    await Promise.all(
      Array.from({ length: 30 }, (_, i) =>
        Promise.resolve().then(() =>
          store.append(meta.id, { role: "user", text: `m${i}` }),
        ),
      ),
    );

    expect(store.messages(meta.id)).toHaveLength(30);
  });

  it("keeps a corrupt partial line from breaking the rest", () => {
    const store = new SessionStore(path.join(tmp, "s3"));
    const meta = store.create("files", tmp);
    store.append(meta.id, { role: "user", text: "good1" });

    // Simulate a write interrupted mid-line (process killed).
    fs.appendFileSync(path.join(tmp, "s3", meta.id + ".jsonl"), '{"kind":"message","role":"assist');

    store.append(meta.id, { role: "assistant", text: "good2" });

    const messages = store.messages(meta.id);
    expect(messages.map((m) => m.text)).toEqual(["good1", "good2"]);
  });
});
