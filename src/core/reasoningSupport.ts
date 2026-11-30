import type { ApiFormat } from "./models";

export type ReasoningSupport = "auto" | "supported" | "unsupported";

const REASONING_MODEL_PATTERNS = [
  /^(?:o[134](?:-|$)|gpt-(?:5|6)(?:[.-]|$))/i,
  /^claude-(?:3[.-]7|4)(?:[.-]|$)/i,
  /^gemini-(?:2\.5|3)(?:-|$)/i,
  /^deepseek-(?:reasoner|r1)(?:-|$)/i,
  /^(?:qwq|qwen3)(?:-|$)/i,
  /^glm-(?:z1|4\.5|5)(?:-|$)/i,
];

export function isReasoningSupport(value: unknown): value is ReasoningSupport {
  return value === "auto" || value === "supported" || value === "unsupported";
}

/** Conservative defaults for common reasoning model families; unknown models stay off. */
export function resolveReasoningSupport(
  support: ReasoningSupport,
  modelId: string,
  _apiFormat: ApiFormat,
): boolean {
  if (support === "supported") return true;
  if (support === "unsupported") return false;
  return REASONING_MODEL_PATTERNS.some((pattern) => pattern.test(modelId.trim()));
}
