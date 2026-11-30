import { describe, it, expect } from "vitest";
import { runOfflineTurn } from "../src/main/chat";
import { getAgent } from "../src/core/agents";

describe("runOfflineTurn", () => {
  it("streams the reply in chunks and finishes with the full text", async () => {
    const chunks: string[] = [];
    let done = "";
    const body = await runOfflineTurn(
      {
        agent: getAgent("humanize"),
        skills: { "humanize-zh": "a".repeat(50), "tone-academic": "b".repeat(50) },
        workspace: "C:/work",
        onDelta: (t) => chunks.push(t),
        onDone: (t) => (done = t),
        onError: () => {},
      },
      "帮我把这段话去 AI 味",
    );

    expect(chunks.length).toBeGreaterThan(3);
    expect(chunks.join("")).toBe(body);
    expect(done).toBe(body);
  });

  it("reports the tool count for the active agent", async () => {
    let body = "";
    await runOfflineTurn(
      {
        agent: getAgent("figure"),
        skills: {},
        workspace: "C:/work",
        onDelta: () => {},
        onDone: (t) => (body = t),
        onError: () => {},
      },
      "画个图",
    );
      expect(body).toContain("可用工具 7 个");
    expect(body).toContain("run_script");
  });

  it("says no tools for a tool-less agent", async () => {
    let body = "";
    await runOfflineTurn(
      {
        agent: { ...getAgent("humanize"), tools: [] },
        skills: {},
        workspace: "C:/work",
        onDelta: () => {},
        onDone: (t) => (body = t),
        onError: () => {},
      },
      "你好",
    );
    expect(body).toContain("可用工具 0 个");
    expect(body).toContain("无");
  });
});
