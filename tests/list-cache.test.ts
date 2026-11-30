import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { SessionStore } from "../src/core/session";

/**
 * The list snapshot is an optimisation, never a source of staleness.
 *
 * A cached list that survives an external edit would show the user a title that
 * no longer exists on disk — the kind of bug that looks like data loss.
 */

let tmp: string;
let dir: string;
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "unix-lc-"));
  dir = path.join(tmp, "s");
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

function header(id: string, title: string, updatedAt = "2026-11-05T00:00:00.000Z"): string {
  return JSON.stringify({ kind: "header", id, agentId: "files", workspace: "w", title, createdAt: updatedAt, updatedAt }) + "\n";
}

describe("list snapshot invalidation", () => {
  it("reflects a session created through the store", () => {
    const store = new SessionStore(dir);
    store.create("files", tmp, "第一个");
    expect(store.list()).toHaveLength(1);
    store.create("files", tmp, "第二个");
    expect(store.list()).toHaveLength(2);
  });

  it("reflects a session deleted through the store", () => {
    const store = new SessionStore(dir);
    const meta = store.create("files", tmp, "将被删");
    store.create("files", tmp, "留下");
    expect(store.list()).toHaveLength(2);
    store.delete(meta.id);
    expect(store.list().map((s) => s.title)).toEqual(["留下"]);
  });

  it("reflects a rename through the store", () => {
    const store = new SessionStore(dir);
    const meta = store.create("files", tmp, "旧名");
    store.list();
    store.rename(meta.id, "新名");
    expect(store.list()[0]!.title).toBe("新名");
  });

  it("reflects a file added outside the store", async () => {
    const store = new SessionStore(dir);
    store.create("files", tmp, "内部");
    store.list();
    // A different process drops a session in.
    await new Promise((r) => setTimeout(r, 20));
    fs.writeFileSync(path.join(dir, "external.jsonl"), header("external", "外部"));
    expect(store.list().map((s) => s.title).sort()).toEqual(["内部", "外部"]);
  });

  it("reflects a file removed outside the store", async () => {
    const store = new SessionStore(dir);
    const meta = store.create("files", tmp, "会被外部删");
    store.list();
    await new Promise((r) => setTimeout(r, 20));
    fs.rmSync(path.join(dir, meta.id + ".jsonl"));
    expect(store.list()).toHaveLength(0);
  });

  it("does not keep headers for vanished files", () => {
    const store = new SessionStore(dir);
    const meta = store.create("files", tmp, "临时");
    store.list();
    fs.rmSync(path.join(dir, meta.id + ".jsonl"));
    store.list();
    // Re-creating the same id must read fresh, not resurrect the cached header.
    fs.writeFileSync(path.join(dir, meta.id + ".jsonl"), header(meta.id, "重新创建"));
    expect(store.list()[0]!.title).toBe("重新创建");
  });
});
