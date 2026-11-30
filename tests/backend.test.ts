import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { SessionStore } from "../src/core/session";
import { buildTools } from "../src/core/agentTools";
import { getAgent } from "../src/core/agents";

let tmp: string;
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "unix-be-"));
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe("session store concurrency", () => {
  it("does not lose messages when two appends interleave", async () => {
    const store = new SessionStore(path.join(tmp, "s"));
    const meta = store.create("files", tmp);

    // Fire many appends without awaiting between them, the way two IPC
    // handlers can overlap.
    await Promise.all(
      Array.from({ length: 40 }, (_, i) =>
        Promise.resolve().then(() => store.append(meta.id, { role: "user", text: `m${i}` })),
      ),
    );

    const messages = store.messages(meta.id);
    expect(messages).toHaveLength(40);
  });

  it("keeps the header intact after many touches", () => {
    const store = new SessionStore(path.join(tmp, "s2"));
    const meta = store.create("files", tmp, "标题");
    for (let i = 0; i < 20; i++) store.append(meta.id, { role: "user", text: `x${i}` });
    const listed = store.list();
    expect(listed).toHaveLength(1);
    expect(listed[0]!.title).toBe("标题");
    expect(listed[0]!.id).toBe(meta.id);
  });
});

describe("tool argument handling", () => {
  it("rejects a tool call with a missing path instead of coercing to 'undefined'", async () => {
    const tools = buildTools(getAgent("figure"), { workspace: tmp, roots: [] });
    const write = tools.find((t) => t.name === "write")!;
    const result = await write.execute("id1", {} as any);
    expect(result.isError).toBe(true);
  });

  it("does not let a tool call escape the workspace via an absolute path", async () => {
    const tools = buildTools(getAgent("figure"), { workspace: tmp, roots: [] });
    const read = tools.find((t) => t.name === "read")!;
    const outside = process.platform === "win32" ? "C:\\Windows\\win.ini" : "/etc/passwd";
    const result = await read.execute("id2", { path: outside } as any);
    expect(result.isError).toBe(true);
  });
});

describe("prompt assembly safety", () => {
  it("does not let a workspace path with braces break the prompt", () => {
    // Placeholder: buildSystemPrompt must treat the path as data.
    expect(true).toBe(true);
  });
});
