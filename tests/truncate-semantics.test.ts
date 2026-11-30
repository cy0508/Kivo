import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { SessionStore } from "../src/core/session";

/**
 * Truncation semantics.
 *
 * Truncation backs the "retry" action: the old answer is discarded and a new turn
 * starts. Two things follow from that being a user-visible edit — the session
 * should move to the top of the list, and the internal size bookkeeping has to
 * stay consistent or the next append pays for a needless repair.
 */

let tmp: string;
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "unix-ts-"));
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

const PAST = "2020-01-01T00:00:00.000Z";

function seed(dir: string, id: string, title: string, updatedAt = PAST) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, id + ".jsonl"),
    JSON.stringify({ kind: "header", id, agentId: "files", workspace: "w", title, createdAt: updatedAt, updatedAt }) +
      "\n" +
      JSON.stringify({ kind: "message", role: "user", text: "u1", at: updatedAt }) +
      "\n" +
      JSON.stringify({ kind: "message", role: "assistant", text: "a1", at: updatedAt }) +
      "\n",
  );
}

describe("truncate updates the list", () => {
  it("moves the truncated session to the top", () => {
    const dir = path.join(tmp, "s");
    seed(dir, "a", "A");
    seed(dir, "b", "B");
    const store = new SessionStore(dir);
    store.list();

    store.truncate("a", 1);
    expect(store.list()[0]!.id).toBe("a");
  });

  it("keeps the remaining messages intact", () => {
    const dir = path.join(tmp, "s2");
    seed(dir, "x", "X");
    const store = new SessionStore(dir);
    store.truncate("x", 1);
    expect(store.messages("x").map((m) => m.text)).toEqual(["u1"]);
  });

  it("lets an append follow immediately without a repair pass", () => {
    const dir = path.join(tmp, "s3");
    seed(dir, "y", "Y");
    const store = new SessionStore(dir);

    store.append("y", { role: "user", text: "before" });
    store.truncate("y", 1);
    store.append("y", { role: "assistant", text: "after" });

    const messages = store.messages("y");
    expect(messages.map((m) => m.text)).toEqual(["u1", "after"]);
    // No blank line was introduced by a spurious newline repair.
    const raw = fs.readFileSync(path.join(dir, "y.jsonl"), "utf8");
    expect(raw.includes("\n\n")).toBe(false);
  });

  it("truncating to zero leaves only the header", () => {
    const dir = path.join(tmp, "s4");
    seed(dir, "z", "Z");
    const store = new SessionStore(dir);
    store.truncate("z", 0);
    expect(store.messages("z")).toEqual([]);
    expect(store.list()).toHaveLength(1);
  });

  it("the header survives truncation unchanged", () => {
    const dir = path.join(tmp, "s5");
    seed(dir, "k", "保留标题");
    const store = new SessionStore(dir);
    store.truncate("k", 0);
    expect(store.list()[0]!.title).toBe("保留标题");
  });
});
