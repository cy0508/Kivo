import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
// @ts-expect-error TS6142: this runtime test intentionally renders a TSX component.
import EmptyState from "../src/renderer/src/EmptyState";

const agents = [
  { id: "humanize", name: "润色", description: "保留原意与语气，让课程、论文和日常表达自然顺口。" },
  { id: "figure", name: "科研绘图", description: "根据实验数据和研究内容，制作清晰规范的科研图表。" },
  { id: "files", name: "资料整理", description: "整理文献、课件和资料目录，提炼重点并保持文件可追溯。" },
  { id: "schedule", name: "日程编排", description: "上传通知、课程安排或任务资料，提取节点并逐项跟进。" },
  { id: "inspiration", name: "灵感发散", description: "从目标、问题和限制开始，一起发散出不同方向，再找到可以先试的一步。" },
  { id: "companion", name: "贴心闲聊", description: "你可以从今天发生的一件小事开始；我会先听你说，不急着给建议。" },
] as const;

describe("agent-specific empty state", () => {
  it.each(agents)("shows the $name introduction", (agent) => {
    const markup = renderToStaticMarkup(createElement(EmptyState, {
      agent: {
        id: agent.id,
        name: agent.name,
        tagline: "",
        tools: [],
        skills: [],
        channelId: null,
        needsVision: false,
        produces: "text",
      },
      workspace: "D:\\workspace",
      onPick: () => {},
    }));

    expect(markup).toContain(agent.description);
  });

  it("keeps the companion introduction available without a workspace", () => {
    const markup = renderToStaticMarkup(createElement(EmptyState, {
      agent: {
        id: "companion",
        name: "贴心闲聊",
        tagline: "",
        tools: [],
        skills: [],
        channelId: null,
        needsVision: false,
        produces: "text",
      },
      workspace: null,
      onPick: () => {},
    }));

    expect(markup).toContain("你可以从今天发生的一件小事开始");
    expect(markup).toContain("今天有点累，想找人聊聊");
    expect(markup).not.toContain("先在左下角选择工作区目录");
  });

  it("does not show the old generic introduction for supported agents", () => {
    const descriptions = agents.map((agent) => {
      const markup = renderToStaticMarkup(createElement(EmptyState, {
        agent: {
          id: agent.id,
          name: agent.name,
          tagline: "",
          tools: [],
          skills: [],
          channelId: null,
          needsVision: false,
          produces: "text",
        },
        workspace: "D:\\workspace",
        onPick: () => {},
      }));
      return markup.match(/<p class="empty-hint">(.*?)<\/p>/)?.[1] ?? "";
    });

    expect(new Set(descriptions).size).toBe(agents.length);
    expect(descriptions).not.toContain("描述你的任务，助手会开始工作");
  });
});
