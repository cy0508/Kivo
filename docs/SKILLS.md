# Skill 规范

一个 skill 就是一段提示词。它不是插件，不执行代码，只影响助手的行为。

## 目录结构

```
skills/
  humanize-zh/
    SKILL.md          # 必需
  tone-academic/
    SKILL.md
```

## SKILL.md 写法

四段结构，缺一段就会让模型行为不稳定：

```markdown
# 标题

## 目标
这个 skill 让助手达成什么。一句话。

## 规则
具体到可以判定的条目。不要写"要专业"，写"不使用'我觉得''大家都知道'"。

## 硬性要求
不可妥协的项。例如"日期必须来自原文，不允许推算"。

## 输出契约
只输出什么，不输出什么。例如"只输出改写后的正文，不要加'以下是改写版本'"。
```

## 一个助手绑多个 skill

`src/core/agents.ts` 里 `skills` 数组的顺序就是拼接顺序：

```ts
skills: ["figure-design", "mpl-style", "cjk-font"]
```

生成的系统提示词是：

```
你是 Kivo 的「科研绘图」助手。图表生成 · 导出图片。

<figure-design 全文>

<mpl-style 全文>

<cjk-font 全文>

你可以使用以下工具：
- read
- write
...
```

**顺序有意义**：通用规则在前，具体约定在后，后者覆盖前者。`cjk-font` 放在最后，因为它是最具体的约束（不设字体中文就变方块）。

## 已内置的 skill

当前定义了八个智能体、23 个按需拼接的 skill：

| skill | 用途 | 归属助手 |
|---|---|---|
| `humanize-zh` | 中文去 AI 痕迹的删除清单 | 自然润色 |
| `tone-academic` | 学术语气、限定词、术语统一 | 自然润色 |
| `figure-design` | 科研绘图工作流与硬性要求 | 科研绘图 |
| `mpl-style` | Matplotlib 样式约定 | 科研绘图 |
| `cjk-font` | 中文字体回退链 | 科研绘图 |
| `file-triage` | 分类整理的工作方式与安全规则 | 资料整理 |
| `naming-convention` | 文件命名规范与冲突处理 | 资料整理 |
| `schedule-parse` | 通知/课表字段提取与"不推算"约束 | 日程编排 |
| `schedule-planning` | 可执行节点、用户约束、完成跟进与反馈适配 | 日程编排 |
| `ics-export` | RFC 5545 输出规则 | 日程编排 |
| `idea-brainstorming` | 用问题逐步发散、收敛新想法 | 灵感发散 |
| `creative-thinking-lenses` | 以不同思考视角检查创意和假设 | 灵感发散 |
| `supportive-conversation` | 共情倾听、低压力回应与安全边界 | 贴心闲聊 |
| `paper-research` | 拆解研究问题、整理证据与待核实项 | 论文写作 |
| `paper-writing` | 组织论文结构、段落和学术表达 | 论文写作 |
| `citation-integrity` | 引文、DOI 与来源核验规则 | 论文写作 |
| `academic-humanizer` | 减少生硬表达且保留学术准确性 | 论文写作 |
| `ppt-master` | 将演示任务拆成可检查的内容工作流 | 演示文稿 |
| `presentation-brief` | 澄清受众、目标、材料和约束 | 演示文稿 |
| `presentation-story` | 组织演示叙事与页面顺序 | 演示文稿 |
| `presentation-design` | 版式、层级与视觉一致性规则 | 演示文稿 |
| `presentation-qa` | 导出前检查内容和结构 | 演示文稿 |

自然润色与科研绘图的技能内容吸收了本机 Codex 已安装的 `academic-writing-polisher`、`nature-polishing` 与 `nature-figure` 的适用原则；仅提炼通用写作/制图约束，不依赖这些本机技能中的脚本、扩展或目录。

日程规划参考了 [Mishu-skill](https://github.com/T0nyN1/Mishu-skill) 的目标拆解、轻量跟进和低压力复盘思路，并按 Kivo 的文件来源、时间线节点、完成勾选和体验反馈流程重新整理。许可证与来源见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

## 打包

skill 通过 `electron-builder.yml` 的 `extraResources` 复制到安装目录的 `resources/skills/`，
不打进 asar。这样安装后仍可在磁盘上看到和替换，同时开箱即用不需要联网下载。

## 加 skill 的检查清单

- [ ] `SKILL.md` 四段齐全
- [ ] 规则可判定（不写模糊形容词）
- [ ] 输出契约明确说了"不输出什么"
- [ ] 已加入某个助手的 `skills` 数组
- [ ] `npm test` 通过（`skills.test.ts` 会检查文件存在且非空）
