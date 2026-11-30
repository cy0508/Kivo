import type { SessionMeta, StoredMessage } from "./sessionTypes";

/**
 * Conversation export.
 *
 * Students need to hand work in, quote an answer in a report, or keep a copy of a
 * thread before clearing it. Markdown is the format that survives: it opens in
 * Word, Typora, Obsidian and GitHub, and it stays readable as plain text.
 *
 * The export is deliberately faithful rather than pretty: every user prompt and
 * every assistant reply, tool activity summarised on one line each, and the token
 * usage kept as a footnote. Rewriting or merging turns would make the file a
 * different document from the one in the app.
 */

export type ExportableSession = Pick<SessionMeta, "title" | "agentId" | "createdAt" | "updatedAt" | "workspace">;

/** Characters of a tool result kept in the export. */
const TOOL_OUTPUT_CHARS = 600;

function escapeInline(text: string): string {
  // A title with a newline would break the heading; pipes would break a table.
  return text.replace(/\s+/g, " ").trim();
}

function formatTime(iso: string | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/**
 * One Markdown document for one conversation.
 *
 * `agentName` is passed in rather than read from the agent table so a user's
 * renamed agent appears in the export under the name they gave it.
 */
export function buildSessionMarkdown(
  session: ExportableSession,
  messages: readonly StoredMessage[],
  agentName?: string,
): string {
  const title = escapeInline(session.title) || "未命名对话";
  const lines: string[] = [];

  lines.push(`# ${title}`, "");
  const meta: string[] = [];
  if (agentName) meta.push(`- 智能体：${agentName}`);
  if (session.workspace) meta.push(`- 工作区：\`${session.workspace}\``);
  const created = formatTime(session.createdAt);
  const updated = formatTime(session.updatedAt);
  if (created) meta.push(`- 创建于：${created}`);
  if (updated && updated !== created) meta.push(`- 最后更新：${updated}`);
  if (meta.length > 0) lines.push(meta.join("\n"), "");

  lines.push("---", "");

  let totalInput = 0;
  let totalOutput = 0;
  let usageReported = false;

  for (const message of messages) {
    if (message.role === "user") {
      const at = formatTime(message.at);
      lines.push(at ? `## 你 · ${at}` : "## 你", "", message.text.trim(), "");
      continue;
    }

    if (message.role === "tool") {
      const text = message.text.trim();
      const clipped = text.length > TOOL_OUTPUT_CHARS
        ? `${text.slice(0, TOOL_OUTPUT_CHARS)}\n…（已截断，共 ${text.length} 字符）`
        : text;
      lines.push("<details><summary>工具输出</summary>", "", "```", clipped, "```", "", "</details>", "");
      continue;
    }

    const at = formatTime(message.at);
    lines.push(at ? `## Kivo · ${at}` : "## Kivo", "");
    if (message.thinking?.trim()) {
      lines.push("<details><summary>思考过程</summary>", "", message.thinking.trim(), "", "</details>", "");
    }
    lines.push(message.text.trim(), "");

    if (message.usage) {
      usageReported = true;
      totalInput += message.usage.input;
      totalOutput += message.usage.output;
    }
    if (message.artifacts?.length) {
      for (const artifact of message.artifacts) {
        lines.push(`- 附件：${artifact.name}（${artifact.path}）`);
      }
      lines.push("");
    }
  }

  if (usageReported) {
    lines.push(
      "---",
      "",
      `> 用量：输入 ${totalInput.toLocaleString()} tokens，输出 ${totalOutput.toLocaleString()} tokens（模型接口返回的计数）。`,
      "",
    );
  }

  lines.push(`> 由 Kivo 导出于 ${formatTime(new Date().toISOString())}。`, "");

  return lines.join("\n");
}

/** A filesystem-safe filename stem for the export. */
export function exportFilenameStem(title: string): string {
  const cleaned = title
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);
  return cleaned || "Kivo 对话";
}
