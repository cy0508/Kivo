import type { StoredMessage } from "./sessionTypes";

/**
 * Model-facing history.
 *
 * The transcript contains things the model must not see on the next turn: tool
 * output (already consumed) and recorded failures (our own error text — feeding
 * it back teaches the model to imitate it).
 */

const FAILURE_PREFIX = "本次生成失败";

export type HistoryTurn = { role: "user" | "assistant"; text: string };

export function toHistory(messages: readonly StoredMessage[]): HistoryTurn[] {
  return messages
    .filter((m): m is StoredMessage & { role: "user" | "assistant" } =>
      m.role === "user" || m.role === "assistant",
    )
    .filter((m) => !m.text.startsWith(FAILURE_PREFIX))
    .filter((m) => m.text.trim().length > 0)
    .map((m) => ({ role: m.role, text: m.text }));
}
