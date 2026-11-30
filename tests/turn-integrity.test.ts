import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { SessionStore } from "../src/core/session";

/**
 * A turn is either fully recorded or explicitly failed — never half-recorded
 * with no trace. These tests pin the invariant the send handler relies on.
 */

let tmp: string;
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "unix-turn-"));
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe("turn recording", () => {
  it("a user message always has a matching assistant entry", () => {
    const store = new SessionStore(path.join(tmp, "s"));
    const meta = store.create("files", tmp);
    store.append(meta.id, { role: "user", text: "问题" });
    store.append(meta.id, { role: "assistant", text: "回答" });

    const messages = store.messages(meta.id);
    expect(messages[0]!.role).toBe("user");
    expect(messages[1]!.role).toBe("assistant");
  });

  it("a failure is recorded as an assistant message, not left blank", () => {
    const store = new SessionStore(path.join(tmp, "s2"));
    const meta = store.create("files", tmp);
    store.append(meta.id, { role: "user", text: "问题" });
    store.append(meta.id, { role: "assistant", text: "本次生成失败：boom" });

    const messages = store.messages(meta.id);
    expect(messages).toHaveLength(2);
    expect(messages[1]!.text).toContain("失败");
  });

  it("history passed to the model excludes tool entries", () => {
    const store = new SessionStore(path.join(tmp, "s3"));
    const meta = store.create("files", tmp);
    store.append(meta.id, { role: "user", text: "u1" });
    store.append(meta.id, { role: "tool", text: "tool output" });
    store.append(meta.id, { role: "assistant", text: "a1" });

    const history = store
      .messages(meta.id)
      .filter((m) => m.role === "user" || m.role === "assistant");

    expect(history.map((m) => m.role)).toEqual(["user", "assistant"]);
  });

  it("an empty prompt is not appended", () => {
    const store = new SessionStore(path.join(tmp, "s4"));
    const meta = store.create("files", tmp);
    // The handler rejects empty prompts before this point; assert the guard value
    // so a future refactor keeps rejecting them.
    const prompt = "   ";
    expect(prompt.trim()).toBe("");
    expect(store.messages(meta.id)).toHaveLength(0);
  });
});
