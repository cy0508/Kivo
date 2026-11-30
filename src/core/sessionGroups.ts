import type { SessionMeta } from "./sessionTypes";

/**
 * Session grouping for the sidebar.
 *
 * A flat list stops being usable past about a dozen entries. Grouping by
 * today / this week / earlier matches how a student actually looks for a past
 * conversation. Kept in core (not the component) so it can be unit-tested
 * without a DOM.
 */

export type SessionGroup = { label: string; sessions: SessionMeta[] };

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

export function groupSessions(sessions: readonly SessionMeta[], now = new Date()): SessionGroup[] {
  const today = startOfDay(now);
  const weekAgo = today - 6 * 86_400_000;

  const groups: SessionGroup[] = [
    { label: "今天", sessions: [] },
    { label: "最近七天", sessions: [] },
    { label: "更早", sessions: [] },
  ];

  for (const session of sessions) {
    const at = new Date(session.updatedAt).getTime();
    if (Number.isNaN(at)) {
      groups[2]!.sessions.push(session);
      continue;
    }
    if (at >= today) groups[0]!.sessions.push(session);
    else if (at >= weekAgo) groups[1]!.sessions.push(session);
    else groups[2]!.sessions.push(session);
  }

  return groups.filter((g) => g.sessions.length > 0);
}