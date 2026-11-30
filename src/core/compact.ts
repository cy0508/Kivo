/**
 * Conversation compaction.
 *
 * A long conversation eventually fills the model's context window, and the
 * provider rejects the request. cc-haha solves this by summarising the transcript
 * with the model itself and replacing the older turns with that summary; this
 * module is the same idea reduced to what Kivo actually needs.
 *
 * Three pieces, matching cc-haha's naming so the two stay comparable:
 *
 *   threshold   where auto-compaction fires (window minus a reserve)
 *   decision    whether this particular turn should compact
 *   summary     the prompt that produces the replacement text
 *
 * The thresholds are deliberately NOT copied verbatim. cc-haha targets a 200K
 * window with a fixed 13K reserve; Kivo talks to DeepSeek (64K), Qwen (32K) and
 * similar, where a flat 13K would be a fifth of the window. The reserve is capped
 * at a fraction of the window instead, which is the same fix cc-haha applies for
 * its own small-window providers.
 */

/** Kept in sync with sessionTypes.CONTEXT_WINDOW_LEVELS. */
export const COMPACT_BUFFER_TOKENS = 13_000;
export const COMPACT_WARNING_BUFFER_TOKENS = 20_000;

/**
 * Reserve for the summary call itself. The summariser needs room to read the
 * transcript AND write the result, so the threshold must leave it headroom.
 */
export const SUMMARY_RESERVE_TOKENS = 20_000;
const SUMMARY_RESERVE_FRACTION = 0.25;

/**
 * After a compaction the summary is the new floor. If the very next request is
 * already back over this share of the threshold, the compaction freed almost
 * nothing and repeating it would just burn API calls.
 */
export const RAPID_REFILL_MIN_POST_COMPACT_SHARE = 0.75;
export const RAPID_REFILL_TURN_WINDOW = 3;
export const MAX_CONSECUTIVE_RAPID_REFILLS = 3;

/** Stop retrying after this many consecutive failures. */
export const MAX_CONSECUTIVE_COMPACT_FAILURES = 3;

/**
 * Tokens the summariser may use for output. Matches cc-haha's p99.99 observation
 * that a detailed summary lands near 17K.
 */
export const MAX_SUMMARY_OUTPUT_TOKENS = 20_000;

/**
 * Window actually usable for the conversation, i.e. after reserving room for the
 * summary call. Small windows cannot afford a flat 20K reserve.
 */
export function effectiveContextWindow(window: number): number {
  if (!Number.isFinite(window) || window <= 0) return 0;
  const reserve = Math.min(
    SUMMARY_RESERVE_TOKENS,
    Math.floor(window * SUMMARY_RESERVE_FRACTION),
  );
  return Math.max(0, window - reserve);
}

/**
 * Token count at which auto-compaction fires.
 *
 * The buffer is capped at a third of the effective window so a 32K model still
 * gets a threshold that leaves something to summarise, rather than a negative
 * number.
 */
export function autoCompactThreshold(window: number): number {
  const effective = effectiveContextWindow(window);
  if (effective <= 0) return 0;
  const buffer = Math.min(COMPACT_BUFFER_TOKENS, Math.floor(effective / 3));
  return Math.max(0, effective - buffer);
}

export type TokenWarningState = {
  /** Percentage of the effective window still free, 0..100. */
  percentLeft: number;
  /** Close enough to the limit to warn, but not yet compacting. */
  isAboveWarningThreshold: boolean;
  /** Auto-compaction should fire now. */
  isAboveAutoCompactThreshold: boolean;
  /** Even a manual compaction is pointless; the request will be rejected. */
  isAtBlockingLimit: boolean;
  /** The token count auto-compaction targets. */
  autoCompactThreshold: number;
};

export function calculateTokenWarningState(
  usedTokens: number,
  window: number,
): TokenWarningState {
  const effective = effectiveContextWindow(window);
  const threshold = autoCompactThreshold(window);
  const percentLeft = effective > 0
    ? Math.max(0, Math.round(((effective - usedTokens) / effective) * 100))
    : 0;
  return {
    percentLeft,
    isAboveWarningThreshold: usedTokens >= threshold - COMPACT_WARNING_BUFFER_TOKENS,
    isAboveAutoCompactThreshold: threshold > 0 && usedTokens >= threshold,
    // Below this the request is already too long; compacting cannot help.
    isAtBlockingLimit: effective > 0 && usedTokens >= effective,
    autoCompactThreshold: threshold,
  };
}

export type CompactTrackingState = {
  /** Consecutive failed attempts; reset on success. */
  consecutiveFailures: number;
  /** Consecutive compactions that each refilled immediately. */
  consecutiveRapidRefills: number;
  /** Turn index of the last compaction, for the rapid-refill check. */
  lastCompactTurn?: number;
  /** Token count right after the last compaction. */
  lastPostCompactTokens?: number;
};

export function initialCompactTracking(): CompactTrackingState {
  return { consecutiveFailures: 0, consecutiveRapidRefills: 0 };
}

export type CompactDecision =
  | { compact: false; reason: "disabled" | "below-threshold" | "already-compacting" | "circuit-open" | "nothing-to-compact" | "rapid-refill" }
  | { compact: true; reason: "over-threshold" };

/**
 * Whether this turn should compact automatically.
 *
 * Pure on purpose: the caller owns the token count and the tracking state, so the
 * decision is testable without a provider or a store.
 */
export function decideAutoCompact(input: {
  enabled: boolean;
  usedTokens: number;
  window: number;
  /** Messages that would be summarised; fewer than two is not worth a call. */
  messageCount: number;
  /** A compaction is already running for this session. */
  inProgress: boolean;
  tracking: CompactTrackingState;
  turnIndex: number;
}): CompactDecision {
  if (!input.enabled) return { compact: false, reason: "disabled" };
  if (input.inProgress) return { compact: false, reason: "already-compacting" };
  if (input.tracking.consecutiveFailures >= MAX_CONSECUTIVE_COMPACT_FAILURES) {
    return { compact: false, reason: "circuit-open" };
  }
  if (input.messageCount < 2) return { compact: false, reason: "nothing-to-compact" };
  if (input.tracking.consecutiveRapidRefills >= MAX_CONSECUTIVE_RAPID_REFILLS) {
    return { compact: false, reason: "rapid-refill" };
  }
  const threshold = autoCompactThreshold(input.window);
  if (threshold <= 0 || input.usedTokens < threshold) {
    return { compact: false, reason: "below-threshold" };
  }
  return { compact: true, reason: "over-threshold" };
}

/**
 * Whether the previous compaction actually helped.
 *
 * A compaction that leaves the context above RAPID_REFILL_MIN_POST_COMPACT_SHARE of
 * the threshold freed almost nothing; doing it again next turn would spend another
 * API call for the same result. Only counts when the refill is also quick, so a
 * genuinely useful compaction every few turns is not penalised.
 */
export function getRapidRefillDecision(input: {
  tracking: CompactTrackingState;
  currentTokens: number;
  window: number;
  turnIndex: number;
}): { rapid: boolean; nextTracking: CompactTrackingState } {
  const { tracking } = input;
  if (tracking.lastCompactTurn === undefined || tracking.lastPostCompactTokens === undefined) {
    return { rapid: false, nextTracking: tracking };
  }
  const threshold = autoCompactThreshold(input.window);
  const turnsSince = input.turnIndex - tracking.lastCompactTurn;
  const refilledFast = turnsSince <= RAPID_REFILL_TURN_WINDOW;
  const freedLittle = tracking.lastPostCompactTokens >= threshold * RAPID_REFILL_MIN_POST_COMPACT_SHARE;
  if (!refilledFast || !freedLittle) {
    return { rapid: false, nextTracking: tracking };
  }
  return {
    rapid: true,
    nextTracking: {
      ...tracking,
      consecutiveRapidRefills: tracking.consecutiveRapidRefills + 1,
    },
  };
}

/**
 * How many trailing messages to keep verbatim.
 *
 * The summary replaces the middle of the transcript; the most recent turns stay
 * because they carry the immediate task. cc-haha keeps a window by token budget;
 * a count is enough here and much easier to reason about.
 */
export const KEEP_RECENT_MESSAGES = 4;

/** The roles a transcript can carry; mirrors StoredMessage["role"]. */
export type TranscriptRole = "user" | "assistant" | "tool";

export type TranscriptMessage = { role: TranscriptRole; text: string };

export type CompactSplit = {
  /** Messages folded into the summary. */
  older: readonly TranscriptMessage[];
  /** Messages preserved verbatim. */
  recent: readonly TranscriptMessage[];
};

/**
 * Split a transcript into "summarise this" and "keep this".
 *
 * The cut is placed on a user message so the retained tail never starts with a
 * dangling assistant reply, which some providers reject.
 */
export function splitForCompact(
  messages: readonly TranscriptMessage[],
  keepRecent = KEEP_RECENT_MESSAGES,
): CompactSplit {
  if (messages.length <= keepRecent) {
    return { older: [], recent: messages };
  }
  let cut = messages.length - keepRecent;
  while (cut > 0 && messages[cut]?.role !== "user") cut -= 1;
  if (cut <= 0) {
    // No user message in range: fall back to the plain boundary rather than
    // folding the whole transcript into the summary.
    cut = Math.max(0, messages.length - keepRecent);
  }
  return { older: messages.slice(0, cut), recent: messages.slice(cut) };
}

/** Rendered into the transcript so the boundary is visible, not silent. */
export const COMPACT_MARKER = "【已压缩对话】";

export function formatCompactMessage(summary: string): string {
  return `${COMPACT_MARKER}\n\n${summary.trim()}`;
}

/**
 * Prompt for the summariser.
 *
 * The nine sections are cc-haha's, minus the sections that only make sense for its
 * own toolset (MCP servers, sub-agents). The no-tools preamble is kept verbatim in
 * spirit: without it a tool-capable model sometimes answers with a tool call and
 * wastes the single turn the summariser is allowed.
 */
export function buildCompactPrompt(input: {
  /** Everything being replaced. */
  transcript: string;
  /** The agent's name, so the summary can say what the assistant was doing. */
  agentName?: string;
}): string {
  const agentLine = input.agentName ? `\n当前智能体：${input.agentName}` : "";
  return `关键要求：只输出文本，不要调用任何工具。你已经在下面的对话里拿到了全部所需信息。调用工具会被拒绝，并浪费你唯一的一次机会。${agentLine}

你的任务是为下面的对话写一份详细摘要，供之后在没有原始对话的情况下继续工作使用。先把你对每个消息的梳理写在 <analysis> 标签里，再在 <summary> 标签里给出最终摘要。<analysis> 只是草稿，不会进入上下文。

摘要必须包含以下部分：

1. 用户的核心请求与意图：完整记录用户明确提出的要求，包括措辞上的偏好。
2. 关键技术概念：涉及的技术、框架、库、命令与配置项。
3. 文件与代码：读过、改过、新建的文件路径，以及关键代码片段和修改原因。特别注意最近的修改。
4. 错误与修复：遇到什么错误、如何修复；特别记录用户对做法的纠正。
5. 问题解决过程：已解决的问题与仍在排查的问题。
6. 用户说过的所有原话要点：这些是理解用户意图变化的关键，不要只写你的转述。
7. 待办事项：用户明确要求但尚未完成的事。
8. 当前进度：摘要请求之前正在做的那件事，精确到文件和代码。
9. 下一步：与用户最近一次明确要求直接相关的下一步；如果任务已结束就写"无"。

不要编造没有发生的事。不确定的地方写"未确认"。不要省略错误和用户的纠正。

<conversation>
${input.transcript}
</conversation>`;
}

/**
 * Strip the drafting block from a summary reply.
 *
 * Models follow the <analysis>/<summary> shape most of the time but not always; a
 * reply with no tags is returned as-is rather than discarded, because losing the
 * summary entirely is worse than keeping the scratchpad.
 */
export function extractSummary(reply: string): string {
  const summary = /<summary>([\s\S]*?)<\/summary>/i.exec(reply);
  if (summary?.[1]) return summary[1].trim();
  const withoutAnalysis = reply.replace(/<analysis>[\s\S]*?<\/analysis>/gi, "").trim();
  return withoutAnalysis || reply.trim();
}

/** Render messages into the flat text the summariser reads. */
export function renderTranscript(messages: readonly { role: string; text: string }[]): string {
  const label: Record<string, string> = { user: "用户", assistant: "助手", tool: "工具" };
  return messages
    .map((m) => `[${label[m.role] ?? m.role}]\n${m.text}`)
    .join("\n\n");
}
