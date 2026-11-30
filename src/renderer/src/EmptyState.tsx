import type { AgentRow } from "./env";
import { ArrowUpRightIcon } from "./Icons";
import { agentNeedsWorkspace } from "../../core/agents";

/**
 * Home hero.
 *
 * PI-Desktop shows one mark, one question, and nothing else competing for
 * attention. The starter prompts are quiet rows rather than bordered cards — a
 * new install should look like a place to type, not a feature menu.
 *
 * The prompts come from each agent's own skills, so the first action is a click
 * instead of a guess about what this particular agent can do.
 */

const EXAMPLES: Record<string, { title: string; description: string; prompts: string[] }> = {
  humanize: {
    title: "把机器味的中文改回人话",
    description: "保留原意与语气，让课程、论文和日常表达自然顺口。",
    prompts: [
      "帮我把这段课程论文摘要去掉 AI 味，意思别改",
      "这段实习总结读起来太像模板，改成我自己的语气",
      "把这份通知改写成给学生看的、不带官腔的版本",
    ],
  },
  figure: {
    title: "从数据到可直接投稿的图",
    description: "根据实验数据和研究内容，制作清晰规范的科研图表。",
    prompts: [
      "用这组实验数据画一张折线图，导出 300dpi 的 png 和 pdf",
      "把这张图的字体改成中文可显示，坐标轴加单位",
      "画一张对比柱状图，配色用 viridis，不要 jet",
    ],
  },
  files: {
    title: "把乱掉的目录整理成能找的状态",
    description: "整理文献、课件和资料目录，提炼重点并保持文件可追溯。",
    prompts: [
      "把这个学期的课件按课程分类，保留原文件名",
      "找出重复的 PDF，列出清单但先别删",
      "把所有文件名统一成 日期_课程_类型 的格式",
    ],
  },
  schedule: {
    title: "把资料变成可追踪的时间线",
    description: "上传通知、课程安排或任务资料，提取节点并逐项跟进。",
    prompts: [
      "整理我上传资料中的全部时间节点",
      "根据资料制定按时间顺序的计划",
      "我已经完成所有节点，开始回顾",
    ],
  },
  inspiration: {
    title: "把一个新想法慢慢想清楚",
    description: "从目标、问题和限制开始，一起发散出不同方向，再找到可以先试的一步。",
    prompts: [
      "我有个还不成熟的想法，想和你慢慢梳理",
      "我想做一件事，但还没想清楚从哪里开始",
      "帮我从不同角度看看这个想法：",
    ],
  },
  companion: {
    title: "先把心里的事说出来",
    description: "你可以从今天发生的一件小事开始；我会先听你说，不急着给建议。",
    prompts: [
      "今天有点累，想找人聊聊",
      "我现在有些烦，不知道怎么说",
      "先听我说说今天发生的事",
    ],
  },
  paper: {
    title: "把素材整理成能交的稿子",
    description: "从文献要点、提纲到成稿，逐条标出哪些结论有证据、哪些还需要你补材料。",
    prompts: [
      "把工作区里的文献要点整理成一份文献综述提纲",
      "根据这份实验记录写方法部分，缺的数据标成待确认",
      "检查这篇稿子的引用完整性，找出没有出处的论断",
    ],
  },
  slides: {
    title: "先讲清楚，再做成 PPT",
    description: "先定受众和主线，再生成可编辑的 16:9 原生 PPTX，每页一个结论。",
    prompts: [
      "把这份结课报告做成 10 页的组会汇报 PPT",
      "给开题答辩做一份 12 页的演示文稿，突出研究问题和方法",
      "把这份文档压缩成 6 页，每页只留一个结论",
    ],
  },
};

/**
 * Tool ids are internal names, not copy.
 *
 * This line used to interpolate them straight into the sentence, so the screen
 * read 「可用工具 · read · 导出文件 · generate_image」 — two ids in English, one
 * translated, and none of them saying what the agent can do for the user. The
 * map is the only place those ids become words; a tool it does not know is
 * dropped rather than printed raw, so adding a tool never leaks a new id.
 */
const TOOL_LABELS: Record<string, string> = {
  read: "读取文件",
  ls: "查看目录",
  find: "查找文件",
  grep: "搜索内容",
  write: "写文件",
  edit: "修改文件",
  delete: "删除文件",
  attach_file: "附加文件",
  export_file: "导出文件",
  export_presentation: "导出演示文稿",
  generate_image: "生成图片",
  "bash:python": "运行 Python",
  save_schedule: "保存日程",
};

/**
 * The product mark, not a decorative illustration.
 *
 * This was a cloud outline with two dots — a generic "AI assistant" glyph that said
 * nothing about this product and did not match the icon on the taskbar. The app's
 * own U mark does, so the screen the user lands on is the same identity as the one
 * they launched.
 *
 * One asset, inverted in the dark theme, rather than a second file that can drift.
 */
function Mark() {
  return (
    <img
      className="empty-mark"
      src="./icon.png"
      alt=""
      aria-hidden="true"
      draggable={false}
    />
  );
}

export default function EmptyState({
  agent,
  workspace,
  onPick,
}: {
  agent: AgentRow | null;
  workspace: string | null;
  onPick: (prompt: string) => void;
}) {
  const example = agent ? EXAMPLES[agent.id] : undefined;
  const workspaceRequired = agent ? agentNeedsWorkspace(agent) : true;
  const capabilities = agent
    ? agent.tools.map((tool) => TOOL_LABELS[tool]).filter((label): label is string => Boolean(label))
    : [];

  return (
    <div className="empty view-fade">
      <Mark />

      <h1 className="empty-title">{example?.title ?? "本地 AI 工作台"}</h1>

      <p className="empty-hint">
        {workspace || !workspaceRequired
          ? example?.description ?? "描述你的任务，助手会开始工作"
          : "先在左下角选择工作区目录，然后描述你的任务"}
      </p>

      {example && (
        <div className="empty-starters">
          {example.prompts.map((prompt) => (
            <button key={prompt} className="starter" onClick={() => onPick(prompt)}>
              <span>{prompt}</span>
              <span className="starter-arrow" aria-hidden="true">
                <ArrowUpRightIcon size={12} />
              </span>
            </button>
          ))}
        </div>
      )}

      {capabilities.length > 0 && (
        /* A label and a set of chips, not five items separated by the same dot:
           "能做什么 · 读取文件 · 导出文件" read as four peers, when the first one
           is the heading for the rest. */
        <div className="empty-tools">
          <span className="empty-tools-label">能做什么</span>
          <ul className="empty-tools-list">
            {capabilities.map((label) => (
              <li className="empty-tool" key={label}>{label}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
