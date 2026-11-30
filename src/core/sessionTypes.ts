/**
 * Session shapes shared by the main process, the renderer and the tests.
 *
 * Kept separate from `session.ts` because that module owns `node:fs`, and the
 * renderer must be able to import these types without pulling in Node builtins.
 */

/**
 * The title a session carries before anything has been said in it.
 *
 * Exported because two places need to agree on it: the store that stamps it, and
 * the sidebar that hides a session which never got past this title. A literal in
 * each file is how they drift.
 */
export const DEFAULT_SESSION_TITLE = "新的对话";

export type SessionMeta = {
  id: string;
  agentId: string;
  workspace: string;
  /** Channel selected for this conversation; absent follows agent/global defaults. */
  modelChannelId?: string;
  /** Reasoning effort for future turns in this conversation. */
  reasoningLevel?: ReasoningLevel;
  /** Context window selected for future turns in this conversation. */
  contextWindow?: number;
  title: string;
  createdAt: string;
  updatedAt: string;
  /** Hidden from the main sidebar until the user restores it from settings. */
  archived?: boolean;
  /** Pinned sessions stay above the rest of the active/archived list. */
  pinned?: boolean;
  /** Set only while the transcript lives in the session recycle bin. */
  deletedAt?: string;
  /** Structured plan owned by the schedule agent, restored with the transcript. */
  schedule?: import("./schedule").SchedulePlan;
};

/** New Codex-style levels exposed by the product UI. */
export const REASONING_LEVELS = ["minimal", "low", "medium", "high", "xhigh"] as const;
/** Values kept only so older session files and clients remain readable. */
export const LEGACY_REASONING_LEVELS = ["off", "max"] as const;
export const DEFAULT_REASONING_LEVEL = "low" as const;
export type ReasoningLevel = (typeof REASONING_LEVELS | typeof LEGACY_REASONING_LEVELS)[number];

export function normalizeReasoningLevel(value: unknown): ReasoningLevel {
  if (value === "off") return DEFAULT_REASONING_LEVEL;
  if (value === "max") return "xhigh";
  return (REASONING_LEVELS as readonly unknown[]).includes(value) ? value as ReasoningLevel : DEFAULT_REASONING_LEVEL;
}

/** Context windows accepted by the integrated model selector. */
export const CONTEXT_WINDOW_LEVELS = [8_192, 16_384, 32_768, 65_536, 128_000, 200_000, 500_000, 1_000_000] as const;
export const MIN_CONTEXT_WINDOW = 1_024;
export const MAX_CONTEXT_WINDOW = 1_000_000;

export function isContextWindow(value: unknown): value is number {
  return typeof value === "number"
    && Number.isInteger(value)
    && value >= MIN_CONTEXT_WINDOW
    && value <= MAX_CONTEXT_WINDOW;
}

export function isReasoningLevel(value: unknown): value is ReasoningLevel {
  return typeof value === "string"
    && ([...REASONING_LEVELS, ...LEGACY_REASONING_LEVELS] as readonly string[]).includes(value);
}

export type TokenUsage = {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  totalTokens: number;
  reasoning?: number;
};

export type StoredMessage = {
  role: "user" | "assistant" | "tool";
  text: string;
  at?: string;
  /** Provider-returned reasoning text, when the API exposes it. */
  thinking?: string;
  /** Provider token counts; omitted when the API returned no usage. */
  usage?: TokenUsage;
  /** Explicit state for new assistant turns; absent on older stored messages. */
  usageStatus?: "reported" | "not_reported";
  artifacts?: GeneratedArtifact[];
  /**
   * Set on the synthetic assistant turn that stands in for compacted history.
   *
   * The UI renders it as a boundary rather than a normal reply, and the token
   * accounting must not count the discarded turns it replaced.
   */
  compacted?: boolean;
};

export type GeneratedArtifact = {
  /** Path relative to the app artifact directory, or the session workspace when source is set. */
  path: string;
  name: string;
  mediaType: string;
  size: number;
  /** Workspace files use an explicit workspace root; omitted means app-generated. */
  source?: "workspace";
  /** Absolute workspace root captured when the file was attached. */
  workspace?: string;
};
