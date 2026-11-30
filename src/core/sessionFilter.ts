import type { SessionMeta } from "./sessionTypes";
import { fuzzyMatch } from "./commandSearch";

/**
 * Session filtering.
 *
 * Search across title, agent and workspace path, because a student remembers
 * "that thing I did in the downloads folder" more often than the exact title.
 * Ranking reuses the command palette scorer so the two lists feel consistent.
 */

export function filterSessions(
  sessions: readonly SessionMeta[],
  query: string,
): SessionMeta[] {
  const q = query.trim();
  if (!q) return [...sessions];

  const scored: { session: SessionMeta; score: number; order: number }[] = [];

  sessions.forEach((session, order) => {
    const candidates: [string, number][] = [
      [session.title, 0],
      [session.agentId, -20],
      [session.workspace, -40],
    ];

    let best: number | null = null;
    for (const [text, penalty] of candidates) {
      const match = fuzzyMatch(q, text);
      if (!match) continue;
      const score = match.score + penalty;
      if (best === null || score > best) best = score;
    }

    if (best !== null) scored.push({ session, score: best, order });
  });

  scored.sort((a, b) => b.score - a.score || a.order - b.order);
  return scored.map((s) => s.session);
}
