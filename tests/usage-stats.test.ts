import { describe, it, expect } from "vitest";
import { buildUsageStats, formatTokens, localDateKey } from "../src/core/usageStats";

const usage = (input: number, output: number, cacheRead = 0) => ({
  input,
  output,
  cacheRead,
  cacheWrite: 0,
  totalTokens: input + output + cacheRead,
});

/** A fixed "now" so the test does not drift with the calendar. */
const NOW = new Date(2026, 4, 20, 12, 0, 0);

function at(daysAgo: number, hour = 10): string {
  return new Date(2026, 4, 20 - daysAgo, hour, 0, 0).toISOString();
}

describe("usage statistics", () => {
  it("builds a full 30-day calendar including empty days", () => {
    const stats = buildUsageStats([], NOW);
    expect(stats.days).toHaveLength(30);
    expect(stats.days.at(-1)!.date).toBe("2026-05-20");
    expect(stats.days.every((day) => day.totalTokens === 0)).toBe(true);
  });

  it("sums reported usage into the right local day", () => {
    const stats = buildUsageStats([{
      meta: { agentId: "paper", createdAt: at(1) },
      messages: [
        { role: "assistant", at: at(1), usage: usage(1000, 200), usageStatus: "reported" },
        { role: "assistant", at: at(1, 15), usage: usage(500, 100), usageStatus: "reported" },
      ],
    }], NOW);

    const day = stats.days.find((d) => d.date === "2026-05-19")!;
    expect(day.input).toBe(1500);
    expect(day.output).toBe(300);
    expect(day.totalTokens).toBe(1800);
    expect(day.turns).toBe(2);
    expect(stats.totals.totalTokens).toBe(1800);
  });

  it("ignores user turns", () => {
    const stats = buildUsageStats([{
      meta: { agentId: "paper", createdAt: at(0) },
      messages: [
        { role: "user", at: at(0), usage: usage(9999, 9999) },
      ],
    }], NOW);
    expect(stats.totals.turns).toBe(0);
    expect(stats.totals.totalTokens).toBe(0);
  });

  it("counts unreported turns instead of inventing usage for them", () => {
    const stats = buildUsageStats([{
      meta: { agentId: "paper", createdAt: at(0) },
      messages: [
        { role: "assistant", at: at(0), usageStatus: "not_reported" },
        { role: "assistant", at: at(0), usage: usage(10, 5), usageStatus: "reported" },
      ],
    }], NOW);

    expect(stats.unreportedTurns).toBe(1);
    expect(stats.totals.totalTokens).toBe(15);
  });

  it("drops turns older than the window", () => {
    const stats = buildUsageStats([{
      meta: { agentId: "paper", createdAt: at(60) },
      messages: [{ role: "assistant", at: at(60), usage: usage(100, 100), usageStatus: "reported" }],
    }], NOW);
    expect(stats.totals.turns).toBe(0);
  });

  it("splits by agent and channel, largest first", () => {
    const stats = buildUsageStats([
      {
        meta: { agentId: "paper", modelChannelId: "ch-1", createdAt: at(2) },
        messages: [{ role: "assistant", at: at(2), usage: usage(100, 10), usageStatus: "reported" }],
      },
      {
        meta: { agentId: "slides", modelChannelId: "ch-2", createdAt: at(2) },
        messages: [{ role: "assistant", at: at(2), usage: usage(900, 90), usageStatus: "reported" }],
      },
    ], NOW);

    expect(stats.byAgent.map((a) => a.agentId)).toEqual(["slides", "paper"]);
    expect(stats.byChannel.map((c) => c.channelId)).toEqual(["ch-2", "ch-1"]);
  });

  it("reports the first and last day that had activity", () => {
    const stats = buildUsageStats([{
      meta: { agentId: "paper", createdAt: at(10) },
      messages: [
        { role: "assistant", at: at(10), usage: usage(1, 1), usageStatus: "reported" },
        { role: "assistant", at: at(3), usage: usage(1, 1), usageStatus: "reported" },
      ],
    }], NOW);
    expect(stats.range.from).toBe("2026-05-10");
    expect(stats.range.to).toBe("2026-05-17");
  });

  it("formats token counts compactly", () => {
    expect(formatTokens(0)).toBe("0");
    expect(formatTokens(999)).toBe("999");
    expect(formatTokens(1500)).toBe("1.5k");
    expect(formatTokens(23_400)).toBe("23k");
    expect(formatTokens(1_240_000)).toBe("1.2M");
  });

  it("keys dates in local time, not UTC", () => {
    const key = localDateKey(new Date(2026, 0, 2, 23, 30));
    expect(key).toBe("2026-01-02");
    expect(localDateKey("not a date")).toBe("");
  });
});
