import { describe, it, expect } from "vitest";
import { buildSystemPrompt } from "../src/core/prompt";
import { getAgent } from "../src/core/agents";

/**
 * The system prompt is assembled from data (skill bodies, workspace path) and
 * sent as instructions. Anything that could break the structure — an unterminated
 * fence, a path that looks like a heading, a skill body that closes the system
 * section — has to be considered.
 */

describe("prompt structure", () => {
  it("keeps every declared skill section in order", () => {
    const skills = { a: "# A\nAAA", b: "# B\nBBB", c: "# C\nCCC" };
    const agent = { ...getAgent("figure"), skills: ["a", "b", "c"] };
    const p = buildSystemPrompt(agent, skills, "D:/w");
    expect(p.indexOf("AAA")).toBeLessThan(p.indexOf("BBB"));
    expect(p.indexOf("BBB")).toBeLessThan(p.indexOf("CCC"));
  });

  it("reports a missing skill by name instead of dropping it silently", () => {
    const agent = { ...getAgent("figure"), skills: ["present", "absent"] };
    const p = buildSystemPrompt(agent, { present: "ok" }, "D:/w");
    expect(p).toContain("absent");
    expect(p).toMatch(/未找到/);
  });

  it("ignores a whitespace-only skill body", () => {
    const agent = { ...getAgent("figure"), skills: ["blank"] };
    const p = buildSystemPrompt(agent, { blank: "   \n  " }, "D:/w");
    expect(p).toMatch(/未找到/);
  });

  it("includes the workspace verbatim, including a trailing separator", () => {
    const p = buildSystemPrompt(getAgent("files"), {}, "D:\\work\\proj\\");
    expect(p).toContain("D:\\work\\proj\\");
  });

  it("omits the workspace line when none is given", () => {
    const p = buildSystemPrompt(getAgent("files"), {});
    expect(p).not.toContain("当前工作区");
  });

  it("always ends with the language and honesty instruction", () => {
    const p = buildSystemPrompt(getAgent("humanize"), {}, "D:/w");
    expect(p).toContain("简体中文");
    expect(p).toContain("不要编造");
  });

  it("lists the tool names the model can actually call", () => {
    const p = buildSystemPrompt(getAgent("figure"), {}, "D:/w");
    expect(p).toContain("你可以使用以下工具");
    // The agent declares "bash:python" but the registered tool is run_script;
    // the prompt must advertise the callable name, not the capability id.
    expect(p).toContain("run_script");
    expect(p).not.toContain("bash:python");
    expect(p).toContain("- export_file");
    expect(p).toContain("调用 export_file（导出文件）");
  });

  it("does not list tools for a tool-less agent", () => {
    const agent = { ...getAgent("figure"), tools: [] as string[] };
    expect(buildSystemPrompt(agent, {}, "D:/w")).not.toContain("你可以使用以下工具");
  });

  it("keeps general image guidance subordinate to the agent-specific policy", () => {
    const prompt = buildSystemPrompt(getAgent("inspiration"), {}, "D:/w");
    expect(prompt).toContain("只有当前智能体的专属规则允许时");
    expect(prompt).toContain("普通头脑风暴不要调用图片工具");
  });
});
