import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { SessionStore } from "../src/core/session";

/**
 * Store robustness under the conditions a real session produces.
 *
 * Two things break a transcript store in practice: a half-written final line
 * (process killed mid-write) and a file edited from outside the app. Both are
 * tested here because both silently corrupt every later message rather than
 * failing loudly.
 */

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "unix-conc-"));
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

const HEADER = (id: string) =>
  JSON.stringify({
    kind: "header",
    id,
    agentId: "files",
    workspace: "w",
    title: "t",
    createdAt: "2020-01-01T00:00:00.000Z",
    updatedAt: "2020-01-01T00:00:00.000Z",
  }) + "\n";

describe("half-written files", () => {
  it("repairs a final line that has no newline", () => {
    // Simulates a process killed between the write and the flush.
    const id = "half";
    fs.writeFileSync(
      path.join(dir, id + ".jsonl"),
      HEADER(id) + JSON.stringify({ kind: "message", role: "user", text: "cut off" }),
    );

    const store = new SessionStore(dir);
    store.append(id, { role: "assistant", text: "next" });

    // Without the repair the two lines are glued into one unparseable line.
    expect(store.messages(id).map((m) => m.text)).toEqual(["cut off", "next"]);
  });

  it("survives a corrupt line in the middle", () => {
    const id = "corrupt";
    fs.writeFileSync(
      path.join(dir, id + ".jsonl"),
      HEADER(id) +
        JSON.stringify({ kind: "message", role: "user", text: "before" }) + "\n" +
        "{not json}\n" +
        JSON.stringify({ kind: "message", role: "assistant", text: "after" }) + "\n",
    );

    const store = new SessionStore(dir);
    // The bad line is skipped; the rest of the transcript stays usable.
    expect(store.messages(id).map((m) => m.text)).toEqual(["before", "after"]);
  });

  it("recovers when the file was truncated externally", () => {
    const id = "shrunk";
    fs.writeFileSync(dir + "/" + id + ".jsonl", HEADER(id));
    const store = new SessionStore(dir);
    store.append(id, { role: "user", text: "one" });

    // Something else replaced the file with a shorter one.
    fs.writeFileSync(dir + "/" + id + ".jsonl", HEADER(id));
    store.append(id, { role: "user", text: "two" });

    expect(store.messages(id).map((m) => m.text)).toEqual(["two"]);
  });
});

describe("many sessions", () => {
  it("keeps every transcript separate", () => {
    const store = new SessionStore(dir);
    const ids = ["a", "b", "c"];
    for (const id of ids) {
      fs.writeFileSync(path.join(dir, id + ".jsonl"), HEADER(id));
      store.append(id, { role: "user", text: "for-" + id });
    }
    for (const id of ids) {
      expect(store.messages(id).map((m) => m.text)).toEqual(["for-" + id]);
    }
  });

  it("a missing session reads as empty rather than throwing", () => {
    const store = new SessionStore(dir);
    expect(store.messages("nope")).toEqual([]);
  });

  it("deleting one session leaves the others intact", () => {
    const store = new SessionStore(dir);
    for (const id of ["x", "y"]) {
      fs.writeFileSync(path.join(dir, id + ".jsonl"), HEADER(id));
      store.append(id, { role: "user", text: id });
    }
    store.delete("x");
    expect(store.messages("x")).toEqual([]);
    expect(store.messages("y")).toHaveLength(1);
  });
});
