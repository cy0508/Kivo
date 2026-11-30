/**
 * Fuzzy matching for the command palette.
 *
 * Not a general-purpose fuzzy finder: it scores the way a person scans a list.
 * A prefix match beats a word-start match, which beats a scattered subsequence,
 * and consecutive characters beat scattered ones. Ranking stability matters as
 * much as the score — the list must not reshuffle between keystrokes, or the
 * user's target moves under the cursor.
 */

export type MatchResult = {
  score: number;
  /** Indices in the target string that matched, for highlighting. */
  indices: number[];
};

const SEPARATORS = new Set([" ", "-", "_", "/", ".", ":", "·"]);

function isBoundary(text: string, index: number): boolean {
  if (index === 0) return true;
  const previous = text[index - 1]!;
  if (SEPARATORS.has(previous)) return true;
  // camelCase and CJK runs both read as a new word after an ASCII letter.
  return previous !== previous.toUpperCase() || !/[a-zA-Z]/.test(previous);
}

/**
 * Score one candidate against a query. Returns null when the query is not a
 * subsequence of the candidate at all.
 */
export function fuzzyMatch(query: string, target: string): MatchResult | null {
  const q = query.trim();
  if (!q) return { score: 0, indices: [] };

  const lowerTarget = target.toLowerCase();
  const lowerQuery = q.toLowerCase();

  // Fast path: an exact substring is always the strongest signal.
  const direct = lowerTarget.indexOf(lowerQuery);
  if (direct !== -1) {
    const atBoundary = isBoundary(target, direct);
    const atStart = direct === 0;
    return {
      score: 1000 + (atStart ? 200 : 0) + (atBoundary ? 100 : 0) - direct,
      indices: Array.from({ length: q.length }, (_, i) => direct + i),
    };
  }

  // Subsequence walk with a bonus for runs and word starts.
  const indices: number[] = [];
  let cursor = 0;
  let score = 0;
  let previousIndex = -2;

  for (const char of lowerQuery) {
    const found = lowerTarget.indexOf(char, cursor);
    if (found === -1) return null;

    if (found === previousIndex + 1) score += 12;
    if (isBoundary(target, found)) score += 18;
    score += 1;

    indices.push(found);
    previousIndex = found;
    cursor = found + 1;
  }

  // Prefer compact matches: a short target that contains the whole query reads
  // as more relevant than a long one that happens to contain the letters.
  score -= Math.floor(target.length / 12);

  return { score, indices };
}

export type Rankable = { id: string; label: string; keywords?: readonly string[] };

/**
 * Rank candidates, preserving input order for equal scores so the list does not
 * jump between keystrokes.
 */
export function rankCommands<T extends Rankable>(query: string, items: readonly T[]): (T & { indices: number[] })[] {
  const scored: { item: T; score: number; indices: number[]; order: number }[] = [];

  items.forEach((item, order) => {
    const haystacks = [item.label, ...(item.keywords ?? [])];
    let best: MatchResult | null = null;

    for (const hay of haystacks) {
      const result = fuzzyMatch(query, hay);
      if (!result) continue;
      // A keyword hit scores slightly below a label hit of the same shape.
      const adjusted = hay === item.label ? result.score : result.score - 40;
      if (!best || adjusted > best.score) best = { score: adjusted, indices: result.indices };
    }

    if (best) scored.push({ item, score: best.score, indices: best.indices, order });
  });

  scored.sort((a, b) => b.score - a.score || a.order - b.order);
  return scored.map((s) => ({ ...s.item, indices: s.indices }));
}
