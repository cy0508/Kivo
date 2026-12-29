import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { listSkills, loadSkillBodies } from "../src/core/skillLoader";
import { AGENTS, getAgent } from "../src/core/agents";
import { buildSystemPrompt } from "../src/core/prompt";

/**
 * Built-in skill metadata and packaged skill checks.
 *
 * Skills are prompt fragments, not commands. Their files ship with the app, but
 * the runtime UI does not expose the internal prompt text or skill list.
 */

let root: string;

function writeSkill(id: string, heading: string) {
  fs.mkdirSync(path.join(root, id), { recursive: true });
  fs.writeFileSync(path.join(root, id, "SKILL.md"), `# ${heading}\n\nBody.\n`, "utf8");
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "unix-skills-"));
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe("skill metadata", () => {
  it("reads the title from the first heading", () => {
    // The skills are prose documents; a parser that demanded frontmatter would
    // have meant editing nine files to add metadata they do not need.
    writeSkill("humanize-zh", "中文去 AI 痕迹");
    const skills = listSkills(root, []);
    expect(skills).toHaveLength(1);
    expect(skills[0]!.title).toBe("中文去 AI 痕迹");
  });

  it("falls back to the id when there is no heading", () => {
    // A usable label beats an empty cell.
    fs.mkdirSync(path.join(root, "plain"));
    fs.writeFileSync(path.join(root, "plain", "SKILL.md"), "no heading here\n", "utf8");
    expect(listSkills(root, [])[0]!.title).toBe("plain");
  });

  it("derives usedBy from the agent definitions", () => {
    // The agent definitions are the source of truth; a second copy on the skill
    // would drift.
    writeSkill("shared", "Shared");
    const agents = [
      { id: "a", skills: ["shared"] },
      { id: "b", skills: ["shared"] },
      { id: "c", skills: [] },
    ] as never;
    expect(listSkills(root, agents)[0]!.usedBy).toEqual(["a", "b"]);
  });

  it("ignores a directory without a SKILL.md", () => {
    fs.mkdirSync(path.join(root, "empty"));
    writeSkill("real", "Real");
    expect(listSkills(root, []).map((s) => s.id)).toEqual(["real"]);
  });

  it("returns an empty list when the root is missing", () => {
    expect(listSkills(path.join(root, "nope"), [])).toEqual([]);
  });
});

describe("shipped agents", () => {
  it("every shipped skill is loaded by at least one agent", () => {
    // A skill nothing references is dead weight in the installer and a mystery
    // in the settings panel.
    const shipped = path.resolve(__dirname, "../skills");
    const skills = listSkills(shipped, AGENTS);
    expect(skills.length).toBeGreaterThan(0);
    const orphans = skills.filter((s) => s.usedBy.length === 0).map((s) => s.id);
    expect(orphans, "unused skills: " + orphans.join(", ")).toEqual([]);
  });

  it("every skill an agent names actually exists on disk", () => {
    // A typo here fails silently at runtime: the prompt gets an empty fragment
    // and nothing reports it.
    const shipped = path.resolve(__dirname, "../skills");
    const available = new Set(listSkills(shipped, AGENTS).map((s) => s.id));
    const missing: string[] = [];
    for (const agent of AGENTS) {
      for (const id of agent.skills) {
        if (!available.has(id)) missing.push(`${agent.id} -> ${id}`);
      }
    }
    expect(missing, "missing: " + missing.join(", ")).toEqual([]);
  });

  it("loads each private conversation skill only for its owning agent", () => {
    const shipped = path.resolve(__dirname, "../skills");
    const inspirationAgent = getAgent("inspiration");
    const companionAgent = getAgent("companion");
    const inspirationPrompt = buildSystemPrompt(inspirationAgent, loadSkillBodies(shipped, inspirationAgent));
    const companionPrompt = buildSystemPrompt(companionAgent, loadSkillBodies(shipped, companionAgent));

    expect(inspirationPrompt).toContain("一次只问一个最有价值的问题");
    expect(inspirationPrompt).toContain("灵感卡片");
    expect(inspirationPrompt).not.toContain("不诊断");
    expect(companionPrompt).toContain("不诊断");
    expect(companionPrompt).toContain("当地紧急服务");
    expect(companionPrompt).not.toContain("灵感卡片");
    expect(inspirationPrompt).toContain("export_file");
    expect(companionPrompt).toContain("export_file");
  });

  it("gives the polishing agent a source-grounded claim policy", () => {
    const shipped = path.resolve(__dirname, "../skills");
    const agent = getAgent("humanize");
    const prompt = buildSystemPrompt(agent, loadSkillBodies(shipped, agent));

    expect(prompt).toContain("不得补写原文和用户资料中没有的事实、实验细节、数据、机制、限制或引用");
    expect(prompt).toContain("原文的结论含义和强弱；不能擅自加强，也不能只为显得谨慎而削弱");
    expect(prompt).toContain("只有用户提供的证据明确显示过度断言时");
    expect(prompt).toContain("如果这会实质改变作者观点且证据不足，先询问，不要静默改写");
    expect(prompt).toContain("只有用户明确要求时才改变受众或文体");
    expect(prompt).not.toContain("使用第一人称复数或无人称");
    expect(prompt).not.toContain("<!-- 无需改写 -->");
  });

  it("keeps file-organization instructions aligned with available tools", () => {
    const shipped = path.resolve(__dirname, "../skills");
    const agent = getAgent("files");
    const prompt = buildSystemPrompt(agent, loadSkillBodies(shipped, agent));

    expect(prompt).toContain("当前工具没有移动或重命名能力");
    expect(prompt).toContain("delete 只用于用户明确点名的路径");
    expect(prompt).toContain("当前文件工具不提供修改时间");
  });

  it("gives the figure agent data-integrity and uncertainty rules", () => {
    const shipped = path.resolve(__dirname, "../skills");
    const agent = getAgent("figure");
    const prompt = buildSystemPrompt(agent, loadSkillBodies(shipped, agent));

    expect(prompt).toContain("不得改写、补造、静默筛除或重排原始观测值");
    expect(prompt).toContain("不得猜测缺失的单位");
    expect(prompt).toContain("缺失值、异常值、筛选、汇总、归一化、平滑或插值等处理必须有依据，并在回复中说明");
    expect(prompt).toContain("数据图表使用 Python + Matplotlib");
    expect(prompt).toContain("优先调用 `generate_image`");
    expect(prompt).toContain("图片生成流程");
    expect(prompt).toContain("先读取真实数据，再用 run_script 运行 Python + Matplotlib");
    expect(prompt).toContain("不要重复加 `figures/` 前缀");
  });

  it("loads a planning skill and keeps unclear dates in the timeline for confirmation", () => {
    const shipped = path.resolve(__dirname, "../skills");
    const agent = getAgent("schedule");
    const prompt = buildSystemPrompt(agent, loadSkillBodies(shipped, agent));

    expect(agent.skills).toContain("schedule-planning");
    expect(prompt).toContain("日期不明确的事项保留为待确认节点，dueAt 设为 null");
    expect(prompt).toContain("不要把不确定日期的事项静默跳过");
    expect(prompt).toContain("不要单独向用户输出 JSON 数组");
    expect(prompt).toContain("用户勾选的完成状态是唯一完成依据");
    expect(prompt).toContain("全部节点完成后再引导用户评价安排体验");
    expect(prompt).toContain("口头报告不能直接改写时间线中的完成状态");
    expect(prompt).toContain("只在用户明确要求时生成 ICS");
    expect(prompt).toContain("dueAt 为 null 的节点不得写入 ICS");
    expect(prompt).toContain("使用 write 写入 calendar/ 工作区根目录，传入文件名即可");
    expect(prompt).toContain("不要重复加 calendar/ 前缀");
    expect(prompt).toContain("用户只问资料内容、摘要或单个日期时直接回答");
  });

  it("ships paper and presentation agents with their private skills", () => {
    const shipped = path.resolve(__dirname, "../skills");
    const paper = AGENTS.find((agent) => agent.id === "paper");
    const slides = AGENTS.find((agent) => agent.id === "slides");
    expect(paper).toBeTruthy();
    expect(slides).toBeTruthy();
    expect(paper?.skills).toEqual([
      "paper-research",
      "paper-writing",
      "tone-academic",
      "citation-integrity",
      "academic-humanizer",
    ]);
    expect(slides?.skills).toEqual([
      "ppt-master",
      "presentation-brief",
      "presentation-story",
      "presentation-design",
      "presentation-qa",
    ]);
    const paperPrompt = buildSystemPrompt(paper!, loadSkillBodies(shipped, paper!));
    const slidesPrompt = buildSystemPrompt(slides!, loadSkillBodies(shipped, slides!));
    expect(paperPrompt).toContain("VERIFIED");
    expect(paperPrompt).toContain("不得编造论文、作者、年份、DOI、数据或实验结果");
    expect(paperPrompt).toContain("没有专门的网页或学术数据库检索工具");
    expect(slidesPrompt).toContain("ppt-master");
    expect(slidesPrompt).toContain("export_presentation");
    expect(slidesPrompt).toContain("action title");
    expect(slidesPrompt).toContain("每页一张 PNG 或 JPEG");
    expect(slidesPrompt).toContain("artifactId");
    expect(slidesPrompt).toContain("不得声称已完成像素级视觉检查");
  });

  it("uses Kivo identity throughout installed prompt skills", () => {
    const shipped = path.resolve(__dirname, "../skills");
    // 早期曾把产品名误写成一个错误标识；用拼接构造该字符串，避免它在源码里
    // 以字面量形式残留，同时保留"技能文件不得出现错误品牌"的守卫。
    const staleBrand = ["Uni", "X"].join("");
    for (const skill of listSkills(shipped, AGENTS)) {
      const body = fs.readFileSync(path.join(shipped, skill.id, "SKILL.md"), "utf8");
      expect(body, `${skill.id} contains stale branding`).not.toContain(staleBrand);
    }
    expect(fs.readFileSync(path.join(shipped, "ics-export", "SKILL.md"), "utf8"))
      .toContain("PRODID:-//Kivo//Schedule//CN");
  });
});

describe("panels", () => {
  const settingsSrc = fs.readFileSync(
    path.resolve(__dirname, "../src/renderer/src/Settings.tsx"),
    "utf8",
  );
  const modelsSrc = fs.readFileSync(
    path.resolve(__dirname, "../src/renderer/src/ModelsConfig.tsx"),
    "utf8",
  );

  it("neither the agent nor the skill section is reachable any more", () => {
    // Both pages were removed on request. They only displayed a roster fixed at
    // build time, so there was nothing on them for a user to change - and a
    // settings tab that cannot change anything is worse than no tab, because it
    // teaches the user that the whole panel is mostly inert.
    expect(settingsSrc).not.toMatch(/id: "agents"/);
    expect(settingsSrc).not.toMatch(/id: "skills"/);
  });

  it("keeps model configuration independent from agent assignments", () => {
    expect(modelsSrc).not.toContain("mdl-agent-chip");
    expect(modelsSrc).not.toContain("哪些助手用这个渠道");
    expect(modelsSrc).not.toContain("agentChannels");
  });
});
