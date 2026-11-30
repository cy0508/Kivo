import { describe, it, expect } from "vitest";
import { makeSnippet, searchSession, searchSessions, MAX_HITS_PER_SESSION } from "../src/core/sessionSearch";

const msg = (role: "user" | "assistant" | "tool", text: string, at?: string) => ({ role, text, ...(at ? { at } : {}) });

describe("session full-text search", () => {
  it("finds a match inside a message body, not just the title", () => {
    const hits = searchSession("s1", [
      msg("user", "帮我看看这个"),
      msg("assistant", "参考文献请使用 GB/T 7714 格式。"),
    ], "GB/T");
    expect(hits).toHaveLength(1);
    expect(hits[0]!.messageIndex).toBe(1);
    expect(hits[0]!.role).toBe("assistant");
  });

  it("is case-insensitive", () => {
    const hits = searchSession("s1", [msg("assistant", "Use APA Style here")], "apa style");
    expect(hits).toHaveLength(1);
  });

  it("reports the match position inside the snippet", () => {
    const text = "前言很长很长很长很长很长很长很长很长很长很长很长很长很长很长很长很长的正文，然后提到 引用格式，后面还有内容。";
    const hits = searchSession("s1", [msg("assistant", text)], "引用格式");
    expect(hits).toHaveLength(1);
    const { snippet, matchStart } = hits[0]!;
    expect(snippet.slice(matchStart, matchStart + 4)).toBe("引用格式");
  });

  it("returns one hit per message, capped per session", () => {
    const messages = Array.from({ length: 10 }, (_, i) => msg("user", `第 ${i} 条也提到 论文`));
    const hits = searchSession("s1", messages, "论文");
    expect(hits).toHaveLength(MAX_HITS_PER_SESSION);
    // Different messages, in transcript order.
    expect(hits.map((h) => h.messageIndex)).toEqual([0, 1, 2]);
  });

  it("counts a repeated word inside one message once", () => {
    const hits = searchSession("s1", [msg("user", "论文论文论文")], "论文");
    expect(hits).toHaveLength(1);
  });

  it("returns nothing for an empty query", () => {
    expect(searchSession("s1", [msg("user", "论文")], "   ")).toEqual([]);
  });

  it("keeps conversation order and honours the global limit", () => {
    const sessions = [
      { sessionId: "a", messages: [msg("user", "论文 A")] },
      { sessionId: "b", messages: [msg("user", "论文 B")] },
      { sessionId: "c", messages: [msg("user", "论文 C")] },
    ];
    expect(searchSessions(sessions, "论文", 2).map((h) => h.sessionId)).toEqual(["a", "b"]);
  });

  it("collapses whitespace so a match across a newline still reads well", () => {
    const { snippet } = makeSnippet("第一行\n第二行 关键词", 8, 3);
    expect(snippet).not.toContain("\n");
  });
});
