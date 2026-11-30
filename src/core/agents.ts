/**
 * Built-in agents.
 *
 * Each agent is a policy plus a prompt. The tool list is what the model can
 * see, so an agent that declares no tools is a pure chat agent — there is no
 * runtime rejection path to reason about.
 */

/**
 * Which channel an agent runs on.
 *
 * null means "whatever the user made active" - the useful default, because a
 * person with one API key should configure one channel, not four. An agent that
 * genuinely needs a different model (the figure one needs vision) names a channel
 * explicitly, and the setting is per agent rather than baked in.
 */
export type AgentId = "humanize" | "figure" | "files" | "schedule" | "inspiration" | "companion" | "paper" | "slides";

export type AgentDef = {
  id: AgentId;
  name: string;
  tagline: string;
  /** Agent-visible tools. Omit a tool and the model never learns it exists. */
  tools: readonly string[];
  /** Sub-paths (relative to the workspace root) this agent may touch. */
  roots: readonly string[];
  /** Ordered skill ids; their SKILL.md bodies are concatenated into the prompt. */
  skills: readonly string[];
  /** Channel id chosen by the user; null means the active channel. */
  channelId: string | null;
  /**
   * Whether this agent needs a vision-capable model.
   *
   * A flag rather than a hardcoded channel: which vendor provides vision is the
   * user's business, and pinning it here would make a preset nobody can change.
   */
  needsVision: boolean;
  /** Whether this agent produces files (used by the UI to hint at output). */
  produces: "text" | "files";
};

export const AGENTS: readonly AgentDef[] = [
  {
    id: "humanize",
    name: "自然润色",
    tagline: "按你的语气改写",
    tools: ["read", "export_file", "generate_image"],
    roots: [],
    skills: ["humanize-zh"],
    channelId: null,
    needsVision: false,
    produces: "text",
  },
  {
    id: "figure",
    name: "科研绘图",
    tagline: "按描述出图并导出",
    tools: ["read", "ls", "write", "bash:python", "generate_image", "attach_file", "export_file"],
    roots: ["figures"],
    skills: ["figure-design", "mpl-style", "cjk-font"],
    channelId: null,
    needsVision: true,
    produces: "files",
  },
  {
    id: "files",
    name: "资料整理",
    tagline: "盘点资料，给出整理方案",
    tools: ["read", "ls", "write", "edit", "delete", "find", "grep", "attach_file", "export_file", "generate_image"],
    roots: ["."],
    skills: ["file-triage", "naming-convention"],
    channelId: null,
    needsVision: false,
    produces: "files",
  },
  {
    id: "schedule",
    name: "日程编排",
    tagline: "从资料提取节点并跟进完成",
    tools: ["read", "ls", "write", "save_schedule", "attach_file", "export_file", "generate_image"],
    roots: ["calendar"],
    skills: ["schedule-parse", "schedule-planning", "ics-export"],
    channelId: null,
    needsVision: false,
    produces: "files",
  },
  {
    id: "inspiration",
    name: "灵感发散",
    tagline: "一步步梳理想法，打开新的可能",
    tools: ["export_file", "generate_image"],
    roots: [],
    skills: ["idea-brainstorming", "creative-thinking-lenses"],
    channelId: null,
    needsVision: false,
    produces: "text",
  },
  {
    id: "companion",
    name: "贴心闲聊",
    tagline: "先倾听，再一起理清心情",
    tools: ["export_file", "generate_image"],
    roots: [],
    skills: ["supportive-conversation"],
    channelId: null,
    needsVision: false,
    produces: "text",
  },
  {
    id: "paper",
    name: "论文写作",
    tagline: "从证据梳理到论文成稿",
    tools: ["read", "ls", "find", "grep", "write", "edit", "bash:python", "attach_file", "export_file", "generate_image"],
    roots: ["."],
    skills: ["paper-research", "paper-writing", "tone-academic", "citation-integrity", "academic-humanizer"],
    channelId: null,
    needsVision: false,
    produces: "files",
  },
  {
    id: "slides",
    name: "演示文稿",
    tagline: "先讲清楚，再做成 PPT",
    tools: ["read", "ls", "find", "grep", "write", "edit", "bash:python", "attach_file", "export_presentation", "export_file", "generate_image"],
    roots: ["."],
    skills: ["ppt-master", "presentation-brief", "presentation-story", "presentation-design", "presentation-qa"],
    channelId: null,
    needsVision: true,
    produces: "files",
  },
];

/** Narrow an untrusted value (IPC payload, settings file) to a known agent id. */
export function isValidAgentId(value: unknown): value is AgentId {
  return typeof value === "string" && AGENTS.some((a) => a.id === value);
}

export function getAgent(id: AgentId): AgentDef {
  const found = AGENTS.find((a) => a.id === id);
  if (!found) throw new Error(`unknown agent: ${id}`);
  return found;
}

/**
 * Tools that work without a workspace.
 *
 * `export_file` and `generate_image` write to app-owned directories, so a chat
 * agent can deliver a document or an illustration without the user choosing a
 * folder first.
 */
const WORKSPACE_FREE_TOOLS = new Set(["export_file", "generate_image"]);

export function agentNeedsWorkspace(agent: Pick<AgentDef, "tools">): boolean {
  return agent.tools.some((tool) => !WORKSPACE_FREE_TOOLS.has(tool));
}
