/**
 * Prompt templates.
 *
 * A student writes the same request every week: "把这份通知改写成学生能看懂的
 * 版本", "按课程整理这周的课件", "把这段摘要压到 200 字". Retyping it is the
 * friction this removes.
 *
 * Two sources, kept in one list:
 *
 *   built-in   written here, grouped by agent, curated for campus work
 *   saved      whatever the student keeps from the composer
 *
 * Built-ins are code, not storage: they ship with the app, can be translated or
 * corrected in a release, and cannot be deleted by accident. Saved templates live
 * in localStorage because they are small, personal, and must work in both the
 * desktop and web builds without an IPC round-trip.
 */

export type PromptTemplate = {
  id: string;
  title: string;
  body: string;
  /** Agent id this template is written for; absent means "any agent". */
  agentId?: string;
  /** Where it came from. Saved templates can be removed, built-ins cannot. */
  source: "builtin" | "saved";
};

/**
 * Built-in templates, by agent.
 *
 * Each one is a complete request rather than a keyword: a template that needs the
 * student to finish the sentence in three places is slower than typing it.
 * Placeholders are written as【】so they read as instructions in Chinese.
 */
export const BUILTIN_TEMPLATES: readonly PromptTemplate[] = [
  // ---- 自然润色 ----
  {
    id: "humanize-notice",
    title: "把通知改写成学生能看懂的版本",
    body: "把下面这份通知改写成学生一眼能看懂、不带官腔的版本。保留全部时间、地点、材料和截止要求，不要新增或删掉任何规定。\n\n【粘贴通知原文】",
    agentId: "humanize",
    source: "builtin",
  },
  {
    id: "humanize-abstract",
    title: "压缩摘要到指定字数",
    body: "把下面这段摘要压缩到【200】字以内，保留研究问题、方法、主要结果和结论；不改变事实和数据，不要加没有出现过的结论。\n\n【粘贴摘要】",
    agentId: "humanize",
    source: "builtin",
  },
  {
    id: "humanize-tone",
    title: "改成我自己的语气",
    body: "把下面这段文字改成更自然、像我自己写的语气：句子长短有变化，少用套话和排比，保留原意和全部事实。改完告诉我你改了哪些地方、为什么。\n\n【粘贴原文】",
    agentId: "humanize",
    source: "builtin",
  },

  // ---- 科研绘图 ----
  {
    id: "figure-line",
    title: "把这份数据画成折线图",
    body: "用我提供的这组数据画一张折线图：x 轴是【自变量】，y 轴是【因变量】，加上单位、图例和误差说明。中文字体要能正常显示，导出 300dpi 的 PNG 和 PDF。\n\n【粘贴数据或上传 CSV】",
    agentId: "figure",
    source: "builtin",
  },
  {
    id: "figure-fix-font",
    title: "修好图里的中文和坐标轴",
    body: "检查这张图的字体、坐标轴和单位：中文不能显示成方块，坐标轴要有标签和单位，图例不要挡住数据。改完告诉我改了哪些设置。",
    agentId: "figure",
    source: "builtin",
  },
  {
    id: "figure-compare",
    title: "画一组对比图",
    body: "把这几个组的数据画成对比柱状图，配色用色盲友好的方案，标注样本量和显著性，并在图注里写清每个组的含义。\n\n【粘贴分组数据】",
    agentId: "figure",
    source: "builtin",
  },

  // ---- 资料整理 ----
  {
    id: "files-course",
    title: "按课程整理这学期的资料",
    body: "把这个目录里的资料按课程分类整理，保留原文件名，不要删除任何文件。整理完给我一份清单：每个课程有哪些文件、哪些是重复的、哪些看起来放错了位置。",
    agentId: "files",
    source: "builtin",
  },
  {
    id: "files-rename",
    title: "统一文件命名",
    body: "把这个目录里的文件统一命名成「日期_课程_类型」的格式，遇到不确定的文件先列出来问我，不要直接改。改完给我一张新旧文件名对照表。",
    agentId: "files",
    source: "builtin",
  },
  {
    id: "files-duplicate",
    title: "找出重复文件",
    body: "找出这个目录里内容重复或高度相似的文件，列出清单和判断依据，先不要删除。告诉我能安全清理哪些、哪些需要我自己确认。",
    agentId: "files",
    source: "builtin",
  },

  // ---- 日程编排 ----
  {
    id: "schedule-extract",
    title: "从通知里提取所有时间节点",
    body: "阅读我上传的资料，把里面所有明确的日期和截止时间提取成时间线。日期不确定的标为待确认，不要推算。整理完告诉我哪些节点需要我补充信息。",
    agentId: "schedule",
    source: "builtin",
  },
  {
    id: "schedule-week",
    title: "按这周的任务排个计划",
    body: "根据我上传的课程安排和作业要求，排一份这周可执行的计划：每个节点写清要做什么、什么时候完成、依据是哪份资料。不要添加资料里没有的任务。",
    agentId: "schedule",
    source: "builtin",
  },
  {
    id: "schedule-ics",
    title: "导出成日历文件",
    body: "把当前时间线里日期明确的节点导出成 .ics 日历文件；日期不确定的不要写进去，也不要在导出时补日期。导出后告诉我哪些节点没有包含。",
    agentId: "schedule",
    source: "builtin",
  },

  // ---- 灵感发散 ----
  {
    id: "inspiration-topic",
    title: "帮我发散一个课题方向",
    body: "我在考虑【课题方向】。请先问我三个关键问题帮我厘清目标、对象和限制，然后给出三个不同角度的可能方向，每个方向说清它解决什么问题、需要什么资源、第一步可以怎么做。",
    agentId: "inspiration",
    source: "builtin",
  },
  {
    id: "inspiration-review",
    title: "从反方角度看看这个想法",
    body: "这是我现在的想法：【描述想法】。请先复述你理解到的重点，再从评审老师的角度指出最可能被质疑的三点，最后给出可以补强的具体做法。",
    agentId: "inspiration",
    source: "builtin",
  },

  // ---- 贴心闲聊 ----
  {
    id: "companion-talk",
    title: "先听我说说今天的事",
    body: "今天有件事想说说，先不用给建议，听我说完就好。\n\n【今天发生的事】",
    agentId: "companion",
    source: "builtin",
  },
  {
    id: "companion-stuck",
    title: "帮我理一理现在的心情",
    body: "我现在有点乱，说不太清楚自己在烦什么。能陪我一句一句理一理吗？一次问一个问题就好。",
    agentId: "companion",
    source: "builtin",
  },

  // ---- 论文写作 ----
  {
    id: "paper-outline",
    title: "先给论文一个可检查的提纲",
    body: "我要写一篇关于【主题】的【课程论文/开题报告/期刊论文】，目标读者是【读者】，篇幅约【字数】。请先给我一个可检查的提纲：每节要回答什么问题、需要什么证据、可能缺什么材料。先不要写正文。",
    agentId: "paper",
    source: "builtin",
  },
  {
    id: "paper-citation",
    title: "检查引用是否完整",
    body: "检查这篇稿子的正文引用和参考文献表：有没有正文引用了但列表里没有的、列表里有但正文没引的、重复的、信息缺字段的。列成清单，不要替我补造 DOI 或页码。",
    agentId: "paper",
    source: "builtin",
  },
  {
    id: "paper-review",
    title: "用审稿人的眼光看一遍",
    body: "请以审稿人的角度读这篇稿子，指出：最可能被质疑的结论、证据不足的地方、结构上可以收紧的部分。每条给出具体位置和修改建议，不要泛泛而谈。",
    agentId: "paper",
    source: "builtin",
  },

  // ---- 演示文稿 ----
  {
    id: "slides-outline",
    title: "先做一份演示故事线",
    body: "我要做一个【时长】分钟的汇报，听众是【听众】，目的是让他们【行动/理解】。请先给我一份 storyboard：每页一个结论式标题、要放什么证据、大概多少字。确认后再生成 PPTX。",
    agentId: "slides",
    source: "builtin",
  },
  {
    id: "slides-from-paper",
    title: "把论文做成汇报幻灯片",
    body: "根据我上传的论文做一份【10】页的组会汇报：先讲清研究问题和动机，再讲方法和结果，最后讲局限和下一步。每页一个主要结论，保留真实的图表和数据来源。",
    agentId: "slides",
    source: "builtin",
  },
  {
    id: "slides-check",
    title: "检查这份演示文稿",
    body: "检查这份演示文稿：每页是不是只有一个主要结论、标题有没有信息量、文字会不会溢出、数据有没有来源、页面之间有没有重复。列出需要改的页和原因。",
    agentId: "slides",
    source: "builtin",
  },
];

/** Templates offered for one agent: its own built-ins, plus anything saved for it or for all. */
export function templatesForAgent(
  templates: readonly PromptTemplate[],
  agentId: string | null,
): PromptTemplate[] {
  if (!agentId) return [...templates];
  return templates.filter((t) => !t.agentId || t.agentId === agentId);
}

/** Case-insensitive filter over title and body, preserving order. */
export function filterTemplates(
  templates: readonly PromptTemplate[],
  query: string,
): PromptTemplate[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [...templates];
  return templates.filter(
    (t) => t.title.toLowerCase().includes(needle) || t.body.toLowerCase().includes(needle),
  );
}

export const TEMPLATE_STORAGE_KEY = "unix.promptTemplates";
export const MAX_SAVED_TEMPLATES = 100;
const MAX_TITLE = 40;
const MAX_BODY = 4000;

/** Parse the saved list defensively; a corrupt entry is dropped, not repaired. */
export function parseSavedTemplates(raw: string | null): PromptTemplate[] {
  if (!raw) return [];
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(value)) return [];

  const out: PromptTemplate[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    const title = typeof record.title === "string" ? record.title.trim().slice(0, MAX_TITLE) : "";
    const body = typeof record.body === "string" ? record.body.trim().slice(0, MAX_BODY) : "";
    if (!title || !body) continue;
    const id = typeof record.id === "string" && /^[a-z0-9-]{1,60}$/i.test(record.id)
      ? record.id
      : `saved-${out.length}`;
    const agentId = typeof record.agentId === "string" && /^[a-z0-9-]{1,40}$/i.test(record.agentId)
      ? record.agentId
      : undefined;
    out.push({ id, title, body, ...(agentId ? { agentId } : {}), source: "saved" });
    if (out.length >= MAX_SAVED_TEMPLATES) break;
  }
  return out;
}

/** Build a saved template from the composer text. Returns null when unusable. */
export function makeSavedTemplate(
  title: string,
  body: string,
  agentId: string | null,
  existingIds: readonly string[],
): PromptTemplate | null {
  const cleanTitle = title.trim().slice(0, MAX_TITLE);
  const cleanBody = body.trim().slice(0, MAX_BODY);
  if (!cleanTitle || !cleanBody) return null;

  // Stable, readable ids keep localStorage diffs legible and avoid collisions
  // without pulling in a uuid dependency.
  let id = `saved-${cleanTitle.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]+/g, "-").slice(0, 24) || "template"}`;
  let suffix = 2;
  const taken = new Set(existingIds);
  while (taken.has(id)) id = `${id.replace(/-\d+$/, "")}-${suffix++}`;

  return {
    id,
    title: cleanTitle,
    body: cleanBody,
    ...(agentId ? { agentId } : {}),
    source: "saved",
  };
}
