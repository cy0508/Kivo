import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { SessionStore } from "../src/core/session";
import { runOfflineTurn } from "../src/main/chat";
import { getAgent } from "../src/core/agents";
import { loadSkillBodies } from "../src/core/skillLoader";

/**
 * End-to-end shape of one send: create a session, stream a turn, persist both
 * messages, then read the transcript back from disk. This mirrors what the
 * ipc:send handler does, without needing an Electron runtime.
 */

let tmp: string;
let store: SessionStore;
const SKILLS = path.resolve(__dirname, "../skills");

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "unix-e2e-"));
  store = new SessionStore(path.join(tmp, "sessions"));
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe("one full send", () => {
  it("persists the user turn and the assistant reply", async () => {
    const agent = getAgent("schedule");
    const meta = store.create(agent.id, tmp, "把课表转成日历");
    const prompt = "把这份课表转成 ics";

    store.append(meta.id, { role: "user", text: prompt });

    const chunks: string[] = [];
    const reply = await runOfflineTurn(
      {
        agent,
        skills: loadSkillBodies(SKILLS, agent),
        workspace: tmp,
        onDelta: (c) => chunks.push(c),
        onDone: () => {},
        onError: () => {},
      },
      prompt,
    );
    store.append(meta.id, { role: "assistant", text: reply });

    const readBack = store.messages(meta.id);
    expect(readBack).toHaveLength(2);
    expect(readBack[0]!.role).toBe("user");
    expect(readBack[1]!.role).toBe("assistant");
    expect(readBack[1]!.text).toBe(reply);
    expect(chunks.join("")).toBe(reply);
  });

  it("shows up in the session list with its title", () => {
    const meta = store.create("files", tmp, "整理下载目录");
    const list = store.list();
    expect(list[0]!.id).toBe(meta.id);
    expect(list[0]!.title).toBe("整理下载目录");
  });

  it("survives a reopen, as a fresh app launch would", async () => {
    const agent = getAgent("humanize");
    const meta = store.create(agent.id, tmp);
    store.append(meta.id, { role: "user", text: "改写这段" });

    const reopened = new SessionStore(path.join(tmp, "sessions"));
    expect(reopened.messages(meta.id)).toHaveLength(1);
    expect(reopened.list()).toHaveLength(1);
  });
});
