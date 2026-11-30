import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { normalizeSchedulePlan, updateScheduleStep } from "../src/core/schedule";
// @ts-expect-error TS6142: this runtime test intentionally renders a TSX component.
import ScheduleTimeline from "../src/renderer/src/ScheduleTimeline";

const basePlan = normalizeSchedulePlan({
  title: "期中项目",
  summary: "按课程通知逐步完成",
  sources: ["课程通知.pdf"],
  steps: [
    { id: "confirm", title: "确认资料", description: "核对提交要求", dueAt: null, source: "课程通知.pdf" },
    { id: "submit", title: "提交报告", description: "上传最终版本", dueAt: "2026-11-03", source: "课程通知.pdf" },
  ],
});

describe("schedule timeline view", () => {
  it("renders source, due date, progress and completion controls", () => {
    const markup = renderToStaticMarkup(createElement(ScheduleTimeline, {
      plan: basePlan,
      onClose: () => {},
      onToggleStep: () => {},
      onSubmitFeedback: () => {},
    }));
    expect(markup).toContain("期中项目");
    expect(markup).toContain("2026年11月3日");
    expect(markup).toContain("课程通知.pdf");
    expect(markup).toContain("0 / 2 项完成");
    expect(markup).toContain("type=\"checkbox\"");
  });

  it("shows the feedback action only after every node is checked", () => {
    const complete = updateScheduleStep(updateScheduleStep(basePlan, "confirm", true), "submit", true);
    const markup = renderToStaticMarkup(createElement(ScheduleTimeline, {
      plan: complete,
      onClose: () => {},
      onToggleStep: () => {},
      onSubmitFeedback: () => {},
    }));
    expect(markup).toContain("所有节点都已完成");
    expect(markup).toContain("完成反馈");
  });
});
