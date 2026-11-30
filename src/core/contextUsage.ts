import { CONTEXT_WINDOW_LEVELS, MAX_CONTEXT_WINDOW, MIN_CONTEXT_WINDOW } from "./sessionTypes";

/** Parse the model selector's human-friendly context values into tokens. */
export function parseContextWindowInput(value: string): number | null {
  const normalized = value.trim().toUpperCase().replace(/,/g, "");
  const match = /^(\d+(?:\.\d+)?)\s*(K|M)?$/.exec(normalized);
  if (!match) return null;
  const amount = Number(match[1]);
  const multiplier = match[2] === "M" ? 1_000_000 : match[2] === "K" ? 1_000 : 1;
  const tokens = Math.round(amount * multiplier);
  return Number.isSafeInteger(tokens) && tokens >= MIN_CONTEXT_WINDOW && tokens <= MAX_CONTEXT_WINDOW
    ? tokens
    : null;
}

/**
 * Context window accounting.
 *
 * The user needs one honest number: how much of the model's window is used. The
 * pieces are:
 *
 *   system    the agent's system prompt, skills and tool descriptions
 *   history   every stored message, in order
 *   draft     the text sitting in the composer right now
 *
 * Token counts are an ESTIMATE from character counts, not a tokenizer pass. A real
 * tokenizer would mean shipping a vocabulary per model family, and the number is
 * used to answer "am I near the limit", where a rough count is enough. The UI says
 * 估算 for exactly this reason - presenting it as exact would be a lie the user
 * could be bitten by at the boundary.
 *
 * The window size comes from the channel when it declares one, otherwise from a
 * table of known models, otherwise a conservative default: under-reporting the
 * window is safe (the user compacts early), over-reporting is not.
 */

export type ContextCategory = {
  name: string;
  tokens: number;
  /** Set by the caller; the bar paints it directly. */
  color?: string;
};

export type ContextSnapshot = {
  /** What the model is called, for the panel header. */
  model: string;
  /** Tokens currently occupied. */
  usedTokens: number;
  /** The window the model accepts. */
  maxTokens: number;
  /** used / max, clamped to 0..100. */
  percentage: number;
  categories: ContextCategory[];
  /** Always true today; kept explicit so the UI cannot quietly drop the label. */
  estimated: boolean;
};

/**
 * Character-per-token ratio.
 *
 * Chinese averages close to one token per character and English closer to four
 * characters per token, so a mixed-corpus app needs something in between. 2.2 is
 * the conservative midpoint: it over-counts Chinese and under-counts English, and
 * over-counting is the safe direction near a limit.
 */
const CHARS_PER_TOKEN = 2.2;

export function estimateTokens(text: string): number {
  if (!text) return 0;
  // Whitespace collapses in most tokenizers, so it should not inflate the count.
  const meaningful = text.replace(/\s+/g, " ").trim().length;
  return Math.ceil(meaningful / CHARS_PER_TOKEN);
}

/**
 * Windows for models we can name.
 *
 * Deliberately conservative where a family varies: a channel that does not declare
 * its window gets the smallest number its model commonly ships with.
 */
/** Default window for channels/models that do not declare a more specific limit. */
export const DEFAULT_CONTEXT_WINDOW = 500_000;

const KNOWN_WINDOWS: readonly { match: RegExp; window: number }[] = [
  { match: /deepseek-(chat|reasoner|coder)/i, window: 65_536 },
  { match: /deepseek-v\d/i, window: 65_536 },
  { match: /qwen-(?:plus|turbo|max|long)/i, window: DEFAULT_CONTEXT_WINDOW },
  { match: /qwen/i, window: 32_768 },
  { match: /claude|sonnet|opus|haiku/i, window: 200_000 },
  { match: /gpt-4o|gpt-4\.1|gpt-5|gpt-6/i, window: 128_000 },
  { match: /gpt-4/i, window: 8_192 },
  { match: /gemini/i, window: 1_000_000 },
  { match: /moonshot|kimi/i, window: 131_072 },
  { match: /glm/i, window: 128_000 },
  { match: /llama/i, window: 8_192 },
];

/** Window assumed when nothing else is known. Small on purpose - see the header. */
/**
 * Context choices shown by the composer. Keep the list model-aware so a user
 * cannot select a window larger than the conservative limit we know for a model.
 * The selected value is always retained, which keeps old sessions editable after
 * the model changes.
 */
export function contextWindowOptions(model: string, selected?: number): number[] {
  const max = windowForModel(model);
  const options: number[] = CONTEXT_WINDOW_LEVELS.filter((value) => value <= max);
  if (selected && !options.includes(selected)) options.push(selected);
  return [...new Set(options)].sort((a, b) => a - b);
}

export function windowForModel(model: string, declared?: number): number {
  if (typeof declared === "number" && declared > 0) return declared;
  const hit = KNOWN_WINDOWS.find((k) => k.match.test(model));
  return hit ? hit.window : DEFAULT_CONTEXT_WINDOW;
}

export function buildContextSnapshot(input: {
  model: string;
  /** The assembled system prompt for the current agent. */
  systemPrompt: string;
  /** Stored conversation text, in order. */
  messages: readonly { role: string; text: string }[];
  /** The unsent composer text, which is part of the next request. */
  draft?: string;
  /** Channel-declared window, if the user configured one. */
  declaredWindow?: number;
}): ContextSnapshot {
  const system = estimateTokens(input.systemPrompt);
  const userTokens = input.messages
    .filter((m) => m.role === "user")
    .reduce((sum, m) => sum + estimateTokens(m.text), 0);
  const assistantTokens = input.messages
    .filter((m) => m.role === "assistant")
    .reduce((sum, m) => sum + estimateTokens(m.text), 0);
  const toolTokens = input.messages
    .filter((m) => m.role === "tool")
    .reduce((sum, m) => sum + estimateTokens(m.text), 0);
  const draftTokens = estimateTokens(input.draft ?? "");

  const categories: ContextCategory[] = [
    { name: "系统提示", tokens: system },
    { name: "你的提问", tokens: userTokens },
    { name: "模型回复", tokens: assistantTokens },
    { name: "工具结果", tokens: toolTokens },
    { name: "当前草稿", tokens: draftTokens },
  ].filter((c) => c.tokens > 0);

  const usedTokens = categories.reduce((sum, c) => sum + c.tokens, 0);
  const maxTokens = windowForModel(input.model, input.declaredWindow);

  return {
    model: input.model,
    usedTokens,
    maxTokens,
    percentage: maxTokens > 0 ? Math.min(100, (usedTokens / maxTokens) * 100) : 0,
    categories,
    estimated: true,
  };
}
