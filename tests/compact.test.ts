import { describe, expect, it } from "vitest";
import {
  autoCompactThreshold,
  buildCompactPrompt,
  calculateTokenWarningState,
  decideAutoCompact,
  effectiveContextWindow,
  extractSummary,
  formatCompactMessage,
  getRapidRefillDecision,
  initialCompactTracking,
  renderTranscript,
  splitForCompact,
  COMPACT_MARKER,
  MAX_CONSECUTIVE_COMPACT_FAILURES,
} from "../src/core/compact";

describe("effectiveContextWindow", () => {
  it("reserves a quarter of a small window rather than a flat 20K", () => {
    // A 32K window cannot afford a 20K reserve; a quarter is 8K.
    expect(effectiveContextWindow(32_000)).toBe(24_000);
  });

  it("caps the reserve at the absolute maximum for large windows", () => {
    expect(effectiveContextWindow(200_000)).toBe(180_000);
  });

  it("returns 0 for a nonsense window instead of a negative number", () => {
    expect(effectiveContextWindow(0)).toBe(0);
    expect(effectiveContextWindow(-5)).toBe(0);
  });
});

describe("autoCompactThreshold", () => {
  it("sits below the effective window", () => {
    const window = 200_000;
    expect(autoCompactThreshold(window)).toBeLessThan(effectiveContextWindow(window));
  });

  it("never goes negative on a tiny window", () => {
    expect(autoCompactThreshold(1_000)).toBeGreaterThanOrEqual(0);
  });
});

describe("calculateTokenWarningState", () => {
  it("reports the remaining share of the effective window", () => {
    const state = calculateTokenWarningState(0, 200_000);
    expect(state.percentLeft).toBe(100);
    expect(state.isAboveAutoCompactThreshold).toBe(false);
  });

  it("fires above the threshold and blocks at the effective limit", () => {
    const window = 200_000;
    const threshold = autoCompactThreshold(window);
    expect(calculateTokenWarningState(threshold, window).isAboveAutoCompactThreshold).toBe(true);
    expect(calculateTokenWarningState(effectiveContextWindow(window), window).isAtBlockingLimit).toBe(true);
  });
});

describe("decideAutoCompact", () => {
  const base = {
    enabled: true,
    usedTokens: 999_999,
    window: 200_000,
    messageCount: 20,
    inProgress: false,
    tracking: initialCompactTracking(),
    turnIndex: 5,
  };

  it("compacts when over the threshold", () => {
    expect(decideAutoCompact(base)).toEqual({ compact: true, reason: "over-threshold" });
  });

  it("stays quiet when disabled", () => {
    expect(decideAutoCompact({ ...base, enabled: false })).toMatchObject({ compact: false, reason: "disabled" });
  });

  it("does not run twice concurrently", () => {
    expect(decideAutoCompact({ ...base, inProgress: true })).toMatchObject({ reason: "already-compacting" });
  });

  it("opens the circuit after repeated failures", () => {
    const tracking = { ...initialCompactTracking(), consecutiveFailures: MAX_CONSECUTIVE_COMPACT_FAILURES };
    expect(decideAutoCompact({ ...base, tracking })).toMatchObject({ reason: "circuit-open" });
  });

  it("refuses to compact a transcript too short to summarise", () => {
    expect(decideAutoCompact({ ...base, messageCount: 1 })).toMatchObject({ reason: "nothing-to-compact" });
  });

  it("stops retrying when compaction keeps thrashing", () => {
    const tracking = { ...initialCompactTracking(), consecutiveRapidRefills: 3 };
    expect(decideAutoCompact({ ...base, tracking })).toMatchObject({ reason: "rapid-refill" });
  });

  it("does nothing below the threshold", () => {
    expect(decideAutoCompact({ ...base, usedTokens: 10 })).toMatchObject({ reason: "below-threshold" });
  });
});

describe("getRapidRefillDecision", () => {
  it("does not flag a first compaction", () => {
    const result = getRapidRefillDecision({
      tracking: initialCompactTracking(),
      currentTokens: 190_000,
      window: 200_000,
      turnIndex: 1,
    });
    expect(result.rapid).toBe(false);
  });

  it("flags a compaction that freed almost nothing and refilled immediately", () => {
    const window = 200_000;
    const threshold = autoCompactThreshold(window);
    const result = getRapidRefillDecision({
      tracking: {
        ...initialCompactTracking(),
        lastCompactTurn: 4,
        lastPostCompactTokens: threshold * 0.9,
      },
      currentTokens: threshold + 1,
      window,
      turnIndex: 5,
    });
    expect(result.rapid).toBe(true);
    expect(result.nextTracking.consecutiveRapidRefills).toBe(1);
  });

  it("does not flag a genuinely useful compaction that freed room", () => {
    const window = 200_000;
    const result = getRapidRefillDecision({
      tracking: {
        ...initialCompactTracking(),
        lastCompactTurn: 4,
        lastPostCompactTokens: 20_000,
      },
      currentTokens: 30_000,
      window,
      turnIndex: 5,
    });
    expect(result.rapid).toBe(false);
  });
});

describe("splitForCompact", () => {
  const messages = [
    { role: "user" as const, text: "一" },
    { role: "assistant" as const, text: "二" },
    { role: "user" as const, text: "三" },
    { role: "assistant" as const, text: "四" },
    { role: "user" as const, text: "五" },
    { role: "assistant" as const, text: "六" },
  ];

  it("keeps the recent tail and summarises the rest", () => {
    const { older, recent } = splitForCompact(messages, 2);
    expect(older.length).toBeGreaterThan(0);
    expect(recent.length).toBe(2);
    expect(older.length + recent.length).toBe(messages.length);
  });

  it("cuts on a user message so the tail never starts with an orphan reply", () => {
    const { recent } = splitForCompact(messages, 3);
    expect(recent[0]?.role).toBe("user");
  });

  it("returns everything as recent when the transcript is already short", () => {
    const { older, recent } = splitForCompact(messages.slice(0, 2), 4);
    expect(older).toHaveLength(0);
    expect(recent).toHaveLength(2);
  });
});

describe("prompt and summary shaping", () => {
  it("forbids tool calls, because the summariser gets one turn", () => {
    const prompt = buildCompactPrompt({ transcript: "[用户]\n你好" });
    expect(prompt).toContain("不要调用任何工具");
    expect(prompt).toContain("你好");
  });

  it("names the agent when one is given", () => {
    const prompt = buildCompactPrompt({ transcript: "x", agentName: "资料整理" });
    expect(prompt).toContain("资料整理");
  });

  it("extracts the summary block and drops the drafting block", () => {
    const reply = "<analysis>草稿</analysis><summary>最终摘要</summary>";
    expect(extractSummary(reply)).toBe("最终摘要");
  });

  it("falls back to the whole reply when the model ignores the tags", () => {
    expect(extractSummary("直接给的摘要")).toBe("直接给的摘要");
  });

  it("strips a lone analysis block", () => {
    expect(extractSummary("<analysis>草稿</analysis>正文")).toBe("正文");
  });

  it("marks the compacted turn so the UI can draw a boundary", () => {
    expect(formatCompactMessage("摘要")).toContain(COMPACT_MARKER);
    expect(formatCompactMessage("  摘要  ")).toContain("摘要");
  });

  it("labels each role in the rendered transcript", () => {
    const text = renderTranscript([
      { role: "user", text: "问" },
      { role: "assistant", text: "答" },
    ]);
    expect(text).toContain("[用户]");
    expect(text).toContain("[助手]");
  });
});
