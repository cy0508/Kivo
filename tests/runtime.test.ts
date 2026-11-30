import { describe, it, expect } from "vitest";
import { buildSystemPrompt } from "../src/core/prompt";
import { getAgent } from "../src/core/agents";

describe("buildSystemPrompt", () => {
  it("includes the agent name and only its declared skills", () => {
    const prompt = buildSystemPrompt(getAgent("humanize"), {
      "humanize-zh": "# 中文去 AI 痕迹\n正文A",
      "tone-academic": "# 学术语气\n正文B",
    });
    expect(prompt).toContain("自然润色");
    expect(prompt).toContain("正文A");
    expect(prompt).not.toContain("正文B");
  });

  it("states the workspace and the tool boundary", () => {
    const prompt = buildSystemPrompt(getAgent("files"), {}, "D:/work/proj");
    expect(prompt).toContain("D:/work/proj");
    expect(prompt).toContain("delete");
  });

  it("omits tool guidance for an agent with no tools", () => {
    const chatOnly = { ...getAgent("humanize"), tools: [] as string[] };
    const prompt = buildSystemPrompt(chatOnly, { "humanize-zh": "x", "tone-academic": "y" });
    expect(prompt).not.toMatch(/你可以使用以下工具/);
  });

  it("lists tools when the agent has any", () => {
    const prompt = buildSystemPrompt(getAgent("humanize"), { "humanize-zh": "x", "tone-academic": "y" });
    expect(prompt).toContain("你可以使用以下工具");
    expect(prompt).toContain("- read");
  });

  it("warns when a skill body is missing instead of silently dropping it", () => {
    const prompt = buildSystemPrompt(getAgent("figure"), { "figure-design": "only one" });
    expect(prompt).toContain("mpl-style");
    expect(prompt).toMatch(/未找到|missing/i);
  });
});
