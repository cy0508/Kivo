import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { SessionStore } from "../src/core/session";

/**
 * Recovery from a damaged transcript.
 *
 * The failure that matters is not "one line is lost" — it is "the session
 * disappeared from the sidebar". A user who opens the app and finds their
 * history gone has no way to know the messages are still on disk.
 */

let dir: string;
let store: SessionStore;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "unix-recover-"));
  store = new SessionStore(path.join(dir, "sessions"));
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

function fileOf(id: string) {
  return path.join(dir, "sessions", `${id}.jsonl`);
}

describe("a damaged header line", () => {
  it("does not hide the session from the list", () => {
    const meta = store.create("files", dir);
    store.append(meta.id, { role: "user", text: "still here" });

    // Corrupt just the header, leaving the message intact.
    const lines = fs.readFileSync(fileOf(meta.id), "utf8").split("\n");
    lines[0] = "{broken json";
    fs.writeFileSync(fileOf(meta.id), lines.join("\n"));

    const listed = store.list();
    // A fresh store so the header cache cannot mask the damage.
    const fresh = new SessionStore(path.join(dir, "sessions"));
    const after = fresh.list();
    expect(after.some((s) => s.id === meta.id)).toBe(true);
    void listed;
  });

  it("still returns the messages", () => {
    const meta = store.create("files", dir);
    store.append(meta.id, { role: "user", text: "first" });
    store.append(meta.id, { role: "assistant", text: "second" });

    const lines = fs.readFileSync(fileOf(meta.id), "utf8").split("\n");
    lines[0] = "garbage";
    fs.writeFileSync(fileOf(meta.id), lines.join("\n"));

    const fresh = new SessionStore(path.join(dir, "sessions"));
    const messages = fresh.messages(meta.id);
    expect(messages).toHaveLength(2);
    expect(messages[0]!.text).toBe("first");
  });

  it("recovered metadata is marked so the user knows it was rebuilt", () => {
    const meta = store.create("files", dir);
    store.append(meta.id, { role: "user", text: "x" });

    const lines = fs.readFileSync(fileOf(meta.id), "utf8").split("\n");
    lines[0] = "not a header";
    fs.writeFileSync(fileOf(meta.id), lines.join("\n"));

    const fresh = new SessionStore(path.join(dir, "sessions"));
    const recovered = fresh.list().find((s) => s.id === meta.id);
    expect(recovered).toBeTruthy();
    // A rebuilt title is honest: the original is genuinely gone.
    expect(recovered!.title).toContain("恢复");
  });
});

describe("a damaged message line", () => {
  it("skips it and keeps the rest", () => {
    const meta = store.create("files", dir);
    store.append(meta.id, { role: "user", text: "good one" });
    store.append(meta.id, { role: "user", text: "good two" });

    const lines = fs.readFileSync(fileOf(meta.id), "utf8").split("\n");
    // Break the second message line.
    lines[2] = "{oops";
    fs.writeFileSync(fileOf(meta.id), lines.join("\n"));

    const messages = store.messages(meta.id);
    expect(messages).toHaveLength(1);
    expect(messages[0]!.text).toBe("good one");
  });

  it("an empty file is an empty session, not an error", () => {
    fs.mkdirSync(path.join(dir, "sessions"), { recursive: true });
    fs.writeFileSync(fileOf("empty"), "");
    const fresh = new SessionStore(path.join(dir, "sessions"));
    expect(fresh.messages("empty")).toEqual([]);
    // No header and no messages means there is nothing to recover.
    expect(fresh.list()).toEqual([]);
  });
});

describe("a healthy session", () => {
  it("keeps its original title", () => {
    const meta = store.create("files", dir);
    store.append(meta.id, { role: "user", text: "hello" });
    const fresh = new SessionStore(path.join(dir, "sessions"));
    const found = fresh.list().find((s) => s.id === meta.id);
    expect(found!.title).not.toContain("恢复");
  });
});
