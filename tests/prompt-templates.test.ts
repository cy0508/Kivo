import { describe, it, expect } from "vitest";
import {
  BUILTIN_TEMPLATES,
  MAX_SAVED_TEMPLATES,
  filterTemplates,
  makeSavedTemplate,
  parseSavedTemplates,
  templatesForAgent,
} from "../src/core/promptTemplates";
import { AGENTS } from "../src/core/agents";

describe("prompt templates", () => {
  it("gives every agent at least two built-in templates", () => {
    for (const agent of AGENTS) {
      const own = BUILTIN_TEMPLATES.filter((t) => t.agentId === agent.id);
      expect(own.length, agent.id).toBeGreaterThanOrEqual(2);
    }
  });

  it("ships templates only for agents that exist", () => {
    const ids = new Set(AGENTS.map((a) => a.id));
    for (const template of BUILTIN_TEMPLATES) {
      if (template.agentId) expect(ids.has(template.agentId as never), template.id).toBe(true);
    }
  });

  it("uses unique ids", () => {
    expect(new Set(BUILTIN_TEMPLATES.map((t) => t.id)).size).toBe(BUILTIN_TEMPLATES.length);
  });

  it("writes complete requests, not keywords", () => {
    // A template that is one short phrase makes the student do the work anyway.
    for (const template of BUILTIN_TEMPLATES) {
      expect(template.body.length, template.id).toBeGreaterThan(20);
    }
  });

  it("offers only the current agent's templates plus generic ones", () => {
    const list = templatesForAgent(BUILTIN_TEMPLATES, "paper");
    expect(list.every((t) => !t.agentId || t.agentId === "paper")).toBe(true);
    expect(list.some((t) => t.agentId === "humanize")).toBe(false);
  });

  it("returns everything when no agent is selected", () => {
    expect(templatesForAgent(BUILTIN_TEMPLATES, null)).toHaveLength(BUILTIN_TEMPLATES.length);
  });

  it("filters on title and body", () => {
    expect(filterTemplates(BUILTIN_TEMPLATES, "日历").every((t) => t.title.includes("日历") || t.body.includes("日历"))).toBe(true);
    expect(filterTemplates(BUILTIN_TEMPLATES, "不存在的词")).toHaveLength(0);
  });

  describe("saved templates", () => {
    it("drops corrupt entries instead of failing the whole list", () => {
      const parsed = parseSavedTemplates(JSON.stringify([
        { id: "ok", title: "有效", body: "正文" },
        { title: "", body: "没有标题" },
        { title: "没有正文", body: "" },
        "not an object",
        null,
      ]));
      expect(parsed).toHaveLength(1);
      expect(parsed[0]!.title).toBe("有效");
      expect(parsed[0]!.source).toBe("saved");
    });

    it("survives invalid JSON", () => {
      expect(parseSavedTemplates("{not json")).toEqual([]);
      expect(parseSavedTemplates(null)).toEqual([]);
    });

    it("caps the list", () => {
      const many = Array.from({ length: MAX_SAVED_TEMPLATES + 20 }, (_, i) => ({
        id: `t${i}`, title: `模板 ${i}`, body: "正文",
      }));
      expect(parseSavedTemplates(JSON.stringify(many))).toHaveLength(MAX_SAVED_TEMPLATES);
    });

    it("builds a readable id and avoids collisions", () => {
      const first = makeSavedTemplate("课程通知改写", "把通知改写成学生版", "humanize", []);
      expect(first?.id.startsWith("saved-")).toBe(true);
      const second = makeSavedTemplate("课程通知改写", "另一个正文", "humanize", [first!.id]);
      expect(second!.id).not.toBe(first!.id);
    });

    it("refuses an empty title or body", () => {
      expect(makeSavedTemplate("", "正文", null, [])).toBeNull();
      expect(makeSavedTemplate("标题", "   ", null, [])).toBeNull();
    });

    it("attaches the agent so it only shows where it belongs", () => {
      const template = makeSavedTemplate("汇报提纲", "先给我一份提纲", "slides", []);
      expect(template?.agentId).toBe("slides");
    });
  });
});
