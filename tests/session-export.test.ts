import { describe, it, expect } from "vitest";
import { buildSessionMarkdown, exportFilenameStem } from "../src/core/sessionExport";

const session = {
  title: "课程论文润色",
  agentId: "humanize",
  workspace: "D:\\notes",
  createdAt: "2026-03-01T08:00:00.000Z",
  updatedAt: "2026-03-01T09:30:00.000Z",
};

describe("conversation export", () => {
  it("writes a title, metadata and both sides of the conversation", () => {
    const md = buildSessionMarkdown(session, [
      { role: "user", text: "帮我把这段改得自然一点" },
      { role: "assistant", text: "改好了：\n\n> 这段实习总结读起来更自然。" },
    ], "自然润色");

    expect(md.startsWith("# 课程论文润色")).toBe(true);
    expect(md).toContain("智能体：自然润色");
    expect(md).toContain("工作区：`D:\\notes`");
    expect(md).toContain("## 你");
    expect(md).toContain("帮我把这段改得自然一点");
    expect(md).toContain("## Kivo");
    expect(md).toContain("这段实习总结读起来更自然");
  });

  it("keeps thinking collapsed and tool output clipped", () => {
    const longOutput = "行\n".repeat(900);
    const md = buildSessionMarkdown(session, [
      { role: "assistant", text: "结果如下", thinking: "先读文件" },
      { role: "tool", text: longOutput },
    ]);

    expect(md).toContain("<details><summary>思考过程</summary>");
    expect(md).toContain("先读文件");
    expect(md).toContain("<details><summary>工具输出</summary>");
    expect(md).toContain("已截断");
    expect(md.length).toBeLessThan(longOutput.length);
  });

  it("sums reported usage into a footnote", () => {
    const md = buildSessionMarkdown(session, [
      {
        role: "assistant",
        text: "好",
        usage: { input: 1200, output: 300, cacheRead: 0, cacheWrite: 0, totalTokens: 1500 },
      },
      {
        role: "assistant",
        text: "再来",
        usage: { input: 800, output: 200, cacheRead: 0, cacheWrite: 0, totalTokens: 1000 },
      },
    ]);

    expect(md).toContain("输入 2,000 tokens");
    expect(md).toContain("输出 500 tokens");
  });

  it("omits the usage footnote when the provider reported nothing", () => {
    const md = buildSessionMarkdown(session, [{ role: "assistant", text: "好" }]);
    expect(md).not.toContain("用量：");
  });

  it("lists generated artifacts", () => {
    const md = buildSessionMarkdown(session, [{
      role: "assistant",
      text: "已生成",
      artifacts: [{ path: "out.docx", name: "out.docx", mediaType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", size: 10 }],
    }]);
    expect(md).toContain("附件：out.docx");
  });

  it("builds a portable filename stem", () => {
    expect(exportFilenameStem("课程/论文:润色?")).toBe("课程 论文 润色");
    expect(exportFilenameStem("   ")).toBe("Kivo 对话");
    expect(exportFilenameStem("a".repeat(200))).toHaveLength(60);
  });

  it("flattens a multi-line title so the heading stays one line", () => {
    const md = buildSessionMarkdown({ ...session, title: "第一行\n第二行" }, []);
    expect(md.startsWith("# 第一行 第二行\n")).toBe(true);
  });
});
