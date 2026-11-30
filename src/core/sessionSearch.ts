import type { StoredMessage } from "./sessionTypes";

/**
 * Full-text search over stored transcripts.
 *
 * The sidebar search only knew titles, so a student who remembered "the answer
 * about citation formats" but not the conversation title could not find it.
 *
 * The scanner is deliberately dumb: case-insensitive substring matching over
 * message text, not a tokenizer or a SQLite FTS index. The corpus is one
 * student's own conversations, usually a few megabytes, and a plain scan keeps
 * the module testable without a database and correct for Chinese, where word
 * segmentation would be the hard part.
 *
 * Snippets are cut around the first match so the row shows why it matched.
 */

export type SearchHit = {
  sessionId: string;
  /** Index into the session's message list, for jump-to-message. */
  messageIndex: number;
  role: "user" | "assistant" | "tool";
  /** A window of text around the first match. */
  snippet: string;
  /** Character offset of the match inside the snippet, for emphasis. */
  matchStart: number;
  matchLength: number;
  at?: string;
};

export type SessionText = {
  sessionId: string;
  messages: Pick<StoredMessage, "role" | "text" | "at">[];
};

/** Characters of context kept on each side of a match. */
const CONTEXT = 42;
/** Hits kept per conversation; more than this and the list stops being scannable. */
export const MAX_HITS_PER_SESSION = 3;

export function makeSnippet(text: string, matchIndex: number, matchLength: number): {
  snippet: string;
  matchStart: number;
} {
  const collapsed = text.replace(/\s+/g, " ");
  // Collapsing whitespace shifts the match, so find it again in the collapsed
  // string. A miss means the match spanned a newline; fall back to the start.
  const needle = text.slice(matchIndex, matchIndex + matchLength);
  const at = collapsed.toLowerCase().indexOf(needle.toLowerCase());
  const position = at === -1 ? 0 : at;
  const start = Math.max(0, position - CONTEXT);
  const end = Math.min(collapsed.length, position + matchLength + CONTEXT);
  const prefix = start > 0 ? "…" : "";
  const suffix = end < collapsed.length ? "…" : "";
  return {
    snippet: prefix + collapsed.slice(start, end) + suffix,
    matchStart: position - start + prefix.length,
  };
}

/**
 * Search one conversation.
 *
 * Returns at most `MAX_HITS_PER_SESSION` hits, each from a different message, in
 * transcript order — a single message repeating the word ten times is one fact,
 * not ten results.
 */
export function searchSession(
  sessionId: string,
  messages: readonly Pick<StoredMessage, "role" | "text" | "at">[],
  query: string,
): SearchHit[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];

  const hits: SearchHit[] = [];
  for (let index = 0; index < messages.length; index++) {
    const message = messages[index]!;
    const text = message.text ?? "";
    const at = text.toLowerCase().indexOf(needle);
    if (at === -1) continue;

    const { snippet, matchStart } = makeSnippet(text, at, needle.length);
    hits.push({
      sessionId,
      messageIndex: index,
      role: message.role,
      snippet,
      matchStart,
      matchLength: needle.length,
      ...(message.at ? { at: message.at } : {}),
    });
    if (hits.length >= MAX_HITS_PER_SESSION) break;
  }
  return hits;
}

/** Search every conversation, keeping the caller's order for equal matches. */
export function searchSessions(
  sessions: readonly SessionText[],
  query: string,
  limit = 40,
): SearchHit[] {
  const needle = query.trim();
  if (!needle) return [];

  const hits: SearchHit[] = [];
  for (const session of sessions) {
    for (const hit of searchSession(session.sessionId, session.messages, needle)) {
      hits.push(hit);
      if (hits.length >= limit) return hits;
    }
  }
  return hits;
}
