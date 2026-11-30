import type { SessionMeta, StoredMessage } from "./sessionTypes";

/**
 * Usage statistics.
 *
 * Students pay for these tokens themselves, and the per-message footnote is
 * useless for the question they actually have: "am I using this a lot this
 * month, and on what". This module turns stored transcripts into a small,
 * honest summary: tokens per day, per agent, and per model channel.
 *
 * Every number comes from usage blocks the provider actually returned. Turns
 * without a usage block are counted as "unreported", never estimated into the
 * totals — a total that quietly invents numbers is worse than one that admits a
 * gap, because the student would budget against it.
 */

export type UsageDay = {
  /** Local date, YYYY-MM-DD. */
  date: string;
  input: number;
  output: number;
  cacheRead: number;
  totalTokens: number;
  /** Assistant turns that reported usage that day. */
  turns: number;
};

export type UsageByAgent = {
  agentId: string;
  input: number;
  output: number;
  totalTokens: number;
  turns: number;
};

export type UsageByChannel = {
  channelId: string;
  input: number;
  output: number;
  totalTokens: number;
  turns: number;
};

export type UsageStats = {
  days: UsageDay[];
  byAgent: UsageByAgent[];
  byChannel: UsageByChannel[];
  totals: { input: number; output: number; cacheRead: number; totalTokens: number; turns: number };
  /** Assistant turns whose provider returned no usage block. */
  unreportedTurns: number;
  /** Sessions that contain at least one message, for context. */
  sessionCount: number;
  /** Oldest and newest day covered by the scan. */
  range: { from: string | null; to: string | null };
};

export type SessionUsageInput = {
  meta: Pick<SessionMeta, "agentId" | "modelChannelId" | "createdAt">;
  messages: readonly Pick<StoredMessage, "role" | "at" | "usage" | "usageStatus">[];
};

/** Local date key, so "today" matches the clock the student is looking at. */
export function localDateKey(value: string | Date): string {
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Number of days kept in the summary. */
export const USAGE_WINDOW_DAYS = 30;

function emptyDay(date: string): UsageDay {
  return { date, input: 0, output: 0, cacheRead: 0, totalTokens: 0, turns: 0 };
}

/**
 * Aggregate the last `windowDays` days, oldest first, including empty days.
 *
 * Empty days are included on purpose: a bar chart with holes silently compresses
 * time and makes a two-week gap look like continuous use.
 */
export function buildUsageStats(
  sessions: readonly SessionUsageInput[],
  now = new Date(),
  windowDays = USAGE_WINDOW_DAYS,
): UsageStats {
  const dayMap = new Map<string, UsageDay>();
  const agentMap = new Map<string, UsageByAgent>();
  const channelMap = new Map<string, UsageByChannel>();
  const totals = { input: 0, output: 0, cacheRead: 0, totalTokens: 0, turns: 0 };
  let unreportedTurns = 0;

  // Build the calendar first so gaps exist.
  const days: UsageDay[] = [];
  for (let offset = windowDays - 1; offset >= 0; offset--) {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset);
    const key = localDateKey(date);
    const day = emptyDay(key);
    dayMap.set(key, day);
    days.push(day);
  }
  const oldest = days[0]!.date;

  for (const session of sessions) {
    for (const message of session.messages) {
      if (message.role !== "assistant") continue;
      if (!message.usage) {
        if (message.usageStatus === "not_reported") unreportedTurns++;
        continue;
      }
      // A turn without a timestamp cannot be placed on the calendar. It still
      // counts toward agent/channel totals, which is what the user asked about.
      const dateKey = message.at ? localDateKey(message.at) : "";
      if (dateKey && dateKey < oldest) continue;

      const usage = message.usage;
      const day = dateKey ? dayMap.get(dateKey) : undefined;
      if (day) {
        day.input += usage.input;
        day.output += usage.output;
        day.cacheRead += usage.cacheRead;
        day.totalTokens += usage.totalTokens;
        day.turns += 1;
      }

      const agent = agentMap.get(session.meta.agentId)
        ?? { agentId: session.meta.agentId, input: 0, output: 0, totalTokens: 0, turns: 0 };
      agent.input += usage.input;
      agent.output += usage.output;
      agent.totalTokens += usage.totalTokens;
      agent.turns += 1;
      agentMap.set(session.meta.agentId, agent);

      const channelId = session.meta.modelChannelId ?? "";
      const channel = channelMap.get(channelId)
        ?? { channelId, input: 0, output: 0, totalTokens: 0, turns: 0 };
      channel.input += usage.input;
      channel.output += usage.output;
      channel.totalTokens += usage.totalTokens;
      channel.turns += 1;
      channelMap.set(channelId, channel);

      totals.input += usage.input;
      totals.output += usage.output;
      totals.cacheRead += usage.cacheRead;
      totals.totalTokens += usage.totalTokens;
      totals.turns += 1;
    }
  }

  return {
    days,
    byAgent: [...agentMap.values()].sort((a, b) => b.totalTokens - a.totalTokens),
    byChannel: [...channelMap.values()].sort((a, b) => b.totalTokens - a.totalTokens),
    totals,
    unreportedTurns,
    sessionCount: sessions.filter((s) => s.messages.length > 0).length,
    range: {
      from: days.find((day) => day.turns > 0)?.date ?? null,
      to: [...days].reverse().find((day) => day.turns > 0)?.date ?? null,
    },
  };
}

/** Compact token label: 1.2k, 340k, 1.1M. */
export function formatTokens(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 10_000) return `${Math.round(value / 1000)}k`;
  if (value >= 1000) return `${(value / 1000).toFixed(1)}k`;
  return String(value);
}
