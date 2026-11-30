import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { SessionStore, SESSION_DELETED_RETENTION_MS } from "../src/core/session";

let tmp: string;
let outside: string;
let deletedDir: string;
let store: SessionStore;

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "unix-session-"));
  outside = path.join(path.dirname(tmp), `${path.basename(tmp)}-outside.jsonl`);
  deletedDir = `${tmp}-deleted`;
  store = new SessionStore(tmp);
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.rmSync(outside, { force: true });
  fs.rmSync(deletedDir, { recursive: true, force: true });
});

describe("SessionStore", () => {
  it("creates a session with an id and metadata", () => {
    const s = store.create("humanize", "C:/work");
    expect(s.id).toBeTruthy();
    expect(s.agentId).toBe("humanize");
    expect(s.workspace).toBe("C:/work");
    expect(store.list()).toHaveLength(1);
  });

  it("appends messages and reads them back in order", () => {
    const s = store.create("files", "C:/work");
    store.append(s.id, { role: "user", text: "第一条" });
    store.append(s.id, { role: "assistant", text: "第二条" });
    const messages = store.messages(s.id);
    expect(messages.map((m) => m.text)).toEqual(["第一条", "第二条"]);
  });

  it("persists generated file references with the assistant reply", () => {
    const s = store.create("companion", "");
    store.append(s.id, {
      role: "assistant",
      text: "已整理好。",
      artifacts: [{
        path: "心情记录.docx",
        name: "心情记录.docx",
        mediaType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        size: 2048,
      }],
    });
    expect(new SessionStore(tmp).messages(s.id)[0]?.artifacts?.[0]?.name).toBe("心情记录.docx");
  });

  it("persists real thinking content and provider token usage with an assistant reply", () => {
    const s = store.create("companion", "");
    store.append(s.id, {
      role: "assistant",
      text: "已整理好。",
      thinking: "先归纳目标，再检查限制。",
      usage: { input: 12, output: 5, cacheRead: 8, cacheWrite: 1, totalTokens: 26 },
      usageStatus: "reported",
    });

    expect(new SessionStore(tmp).messages(s.id)[0]).toMatchObject({
      thinking: "先归纳目标，再检查限制。",
      usage: { input: 12, output: 5, cacheRead: 8, cacheWrite: 1, totalTokens: 26 },
      usageStatus: "reported",
    });
  });

  it("persists when the provider returned no usage instead of treating it as zero", () => {
    const s = store.create("companion", "");
    store.append(s.id, { role: "assistant", text: "完成。", usageStatus: "not_reported" });
    expect(new SessionStore(tmp).messages(s.id)[0]?.usageStatus).toBe("not_reported");
  });

  it("persists nested workspace file references and drops unsafe artifact paths", () => {
    const s = store.create("figure", "C:/work");
    store.append(s.id, {
      role: "assistant",
      text: "图已生成。",
      artifacts: [
        { path: "figures/plot.png", name: "plot.png", mediaType: "image/png", size: 12, source: "workspace", workspace: "C:/work" },
        { path: "../outside.txt", name: "outside.txt", mediaType: "text/plain", size: 5, source: "workspace" },
      ],
    });

    const artifacts = new SessionStore(tmp).messages(s.id)[0]?.artifacts;
    expect(artifacts).toEqual([
      { path: "figures/plot.png", name: "plot.png", mediaType: "image/png", size: 12, source: "workspace", workspace: "C:/work" },
    ]);
  });

  it("persists across instances", () => {
    const s = store.create("figure", "C:/work");
    store.append(s.id, { role: "user", text: "持久化" });
    const reopened = new SessionStore(tmp);
    expect(reopened.messages(s.id)).toHaveLength(1);
  });

  it("renames a session", () => {
    const s = store.create("files", "C:/work");
    store.rename(s.id, "整理下载目录");
    expect(store.list()[0]!.title).toBe("整理下载目录");
  });

  it("persists and clears the model choice for one session", () => {
    const s = store.create("files", "C:/work");

    expect(store.setModelChannel(s.id, "channel-b")).toBe(true);
    expect(new SessionStore(tmp).get(s.id)?.modelChannelId).toBe("channel-b");

    expect(store.setModelChannel(s.id, null)).toBe(true);
    expect(store.get(s.id)?.modelChannelId).toBeUndefined();
  });

  it("persists reasoning levels independently for each session", () => {
    const first = store.create("files", "C:/work");
    const second = store.create("figure", "C:/work");

    expect(first.reasoningLevel).toBe("low");
    expect(store.setReasoningLevel(first.id, "xhigh")).toBe(true);
    expect(new SessionStore(tmp).get(first.id)?.reasoningLevel).toBe("xhigh");
    expect(store.get(second.id)?.reasoningLevel).toBe("low");
  });

  it("persists context window choices independently for each session", () => {
    const first = store.create("files", "C:/work");
    const second = store.create("figure", "C:/work");

    expect(store.setContextWindow(first.id, 1_000_000)).toBe(true);
    expect(new SessionStore(tmp).get(first.id)?.contextWindow).toBe(1_000_000);
    expect(new SessionStore(tmp).get(second.id)?.contextWindow).toBeUndefined();
    expect(store.setContextWindow(first.id, null)).toBe(true);
    expect(store.get(first.id)?.contextWindow).toBeUndefined();
  });

  it("persists the schedule and its completion state with the conversation", () => {
    const session = store.create("schedule", "C:/work");
    const schedule = {
      title: "报名计划",
      summary: "依通知执行",
      sources: ["通知.pdf"],
      steps: [{ id: "confirm", title: "确认资料", description: "核对通知", dueAt: null, source: "通知.pdf", completed: true }],
      createdAt: "2026-10-23T00:00:00.000Z",
      updatedAt: "2026-10-23T00:00:00.000Z",
    };
    expect(store.setSchedule(session.id, schedule)).toBe(true);
    const reopened = new SessionStore(tmp);
    expect(reopened.get(session.id)?.schedule?.steps[0]?.completed).toBe(true);
    expect(reopened.list()[0]?.schedule?.sources).toEqual(["通知.pdf"]);
  });

  it("returns null when asked to update a missing session", () => {
    expect(store.setModelChannel("missing", "channel-a")).toBe(false);
  });

  it("deletes a session and its file", () => {
    const s = store.create("files", "C:/work");
    const file = path.join(tmp, `${s.id}.jsonl`);
    expect(fs.existsSync(file)).toBe(true);
    store.delete(s.id);
    expect(fs.existsSync(file)).toBe(false);
    expect(store.list()).toHaveLength(0);
  });

  it("returns an empty list when nothing exists", () => {
    expect(new SessionStore(path.join(tmp, "empty")).list()).toEqual([]);
  });

  it("separates archived sessions and restores them", () => {
    const session = store.create("files", "C:/work", "稍后整理");
    expect(store.archive(session.id)).toBe(true);
    expect(store.list()).toEqual([]);
    expect(store.list("archived").map((item) => item.id)).toEqual([session.id]);
    expect(store.restoreArchived(session.id)).toBe(true);
    expect(store.list().map((item) => item.id)).toEqual([session.id]);
  });

  it("keeps pinned sessions ahead of ordinary sessions", () => {
    const first = store.create("files", "C:/work", "普通");
    const second = store.create("files", "C:/work", "重要");
    expect(store.pin(first.id)).toBe(true);
    expect(store.list().map((item) => item.id)).toEqual([first.id, second.id]);
    expect(store.pin(first.id, false)).toBe(true);
    expect(store.list().map((item) => item.id)).toHaveLength(2);
  });

  it("moves deleted sessions to a recoverable recycle bin", () => {
    const session = store.create("files", "C:/work", "可恢复");
    store.append(session.id, { role: "user", text: "保留内容" });
    store.delete(session.id);

    expect(fs.existsSync(path.join(tmp, `${session.id}.jsonl`))).toBe(false);
    expect(fs.existsSync(path.join(deletedDir, `${session.id}.jsonl`))).toBe(true);
    expect(store.list()).toEqual([]);
    expect(store.list("deleted").map((item) => item.id)).toEqual([session.id]);
    expect(store.restoreDeleted(session.id)).toBe(true);
    expect(store.list().map((item) => item.id)).toEqual([session.id]);
    expect(store.messages(session.id).map((item) => item.text)).toEqual(["保留内容"]);
  });

  it("cleans deleted sessions after three days", () => {
    const session = store.create("files", "C:/work", "过期");
    store.delete(session.id);
    const file = path.join(deletedDir, `${session.id}.jsonl`);
    const lines = fs.readFileSync(file, "utf8").split("\n").filter(Boolean);
    const header = JSON.parse(lines[0]!);
    header.deletedAt = new Date(Date.now() - SESSION_DELETED_RETENTION_MS - 1).toISOString();
    lines[0] = JSON.stringify(header);
    fs.writeFileSync(file, lines.join("\n") + "\n", "utf8");

    expect(new SessionStore(tmp).list("deleted")).toEqual([]);
    expect(fs.existsSync(file)).toBe(false);
  });

  it("does not read or delete a transcript outside the session directory", () => {
    fs.writeFileSync(
      outside,
      JSON.stringify({
        kind: "header",
        id: "outside",
        agentId: "humanize",
        workspace: "",
        title: "outside",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }) + "\n",
    );

    const outsideId = `../${path.basename(tmp)}-outside`;
    expect(store.get(outsideId)).toBeNull();
    expect(store.messages(outsideId)).toEqual([]);
    expect(() => store.delete(outsideId)).toThrow();
    expect(fs.existsSync(outside)).toBe(true);
  });

  it("skips corrupt lines instead of failing the read", () => {
    const s = store.create("files", "C:/work");
    store.append(s.id, { role: "user", text: "good" });
    fs.appendFileSync(path.join(tmp, `${s.id}.jsonl`), "not json\n");
    expect(store.messages(s.id).map((m) => m.text)).toEqual(["good"]);
  });
});
