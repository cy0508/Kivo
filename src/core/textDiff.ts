/**
 * Line diff for edit previews.
 *
 * An agent that says "edited thesis.md" is asking the student to trust it. The
 * diff is the evidence: two or three added lines and one removed line answer
 * "what did it actually change" without opening the file.
 *
 * A full Myers diff is overkill here. Edits are small (one replacement), and the
 * cost of the simple LCS table is bounded by truncating the inputs: past a few
 * thousand lines a preview is useless anyway, and the whole file is still one
 * click away in the editor.
 */

export type DiffLine = {
  kind: "context" | "add" | "remove";
  text: string;
};

/** Lines per side kept before falling back to a whole-block replacement. */
const MAX_DIFF_LINES = 400;
/** Context lines kept around each change in the compact view. */
export const DIFF_CONTEXT = 2;

function splitLines(text: string): string[] {
  return text.replace(/\r\n?/g, "\n").split("\n");
}

/**
 * Longest common subsequence over lines, returned as an ordered diff.
 *
 * Truncation is honest rather than silent: over the cap the two blocks are
 * compared wholesale, which still shows the right shape (removed block, added
 * block) without pretending to align individual lines.
 */
export function diffLines(before: string, after: string): DiffLine[] {
  const a = splitLines(before);
  const b = splitLines(after);

  if (a.length > MAX_DIFF_LINES || b.length > MAX_DIFF_LINES) {
    return [
      ...a.map((text): DiffLine => ({ kind: "remove", text })),
      ...b.map((text): DiffLine => ({ kind: "add", text })),
    ];
  }

  // dp[i][j] = LCS length of a[i..] and b[j..]
  const dp: number[][] = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      dp[i]![j] = a[i] === b[j]
        ? dp[i + 1]![j + 1]! + 1
        : Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!);
    }
  }

  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      out.push({ kind: "context", text: a[i]! });
      i++;
      j++;
    } else if (dp[i + 1]![j]! >= dp[i]![j + 1]!) {
      out.push({ kind: "remove", text: a[i]! });
      i++;
    } else {
      out.push({ kind: "add", text: b[j]! });
      j++;
    }
  }
  while (i < a.length) out.push({ kind: "remove", text: a[i++]! });
  while (j < b.length) out.push({ kind: "add", text: b[j++]! });
  return out;
}

/**
 * Drop unchanged runs that are far from any change.
 *
 * A one-line edit in a 300-line file should read as three lines plus ellipses,
 * not as the whole file. `DIFF_CONTEXT` lines survive on each side of a change;
 * the gap between two distant changes collapses into a single `context` marker
 * whose text is an ellipsis.
 */
export function compactDiff(lines: readonly DiffLine[], context = DIFF_CONTEXT): DiffLine[] {
  const keep = new Array<boolean>(lines.length).fill(false);
  lines.forEach((line, index) => {
    if (line.kind === "context") return;
    for (let k = Math.max(0, index - context); k <= Math.min(lines.length - 1, index + context); k++) {
      keep[k] = true;
    }
  });

  const out: DiffLine[] = [];
  let skipped = 0;
  lines.forEach((line, index) => {
    if (keep[index]) {
      if (skipped > 0) {
        out.push({ kind: "context", text: `… 省略 ${skipped} 行` });
        skipped = 0;
      }
      out.push(line);
    } else {
      skipped++;
    }
  });
  if (skipped > 0) out.push({ kind: "context", text: `… 省略 ${skipped} 行` });
  return out;
}

/** Counts for the collapsed row: "+3 −1". */
export function diffStats(lines: readonly DiffLine[]): { added: number; removed: number } {
  let added = 0;
  let removed = 0;
  for (const line of lines) {
    if (line.kind === "add") added++;
    else if (line.kind === "remove") removed++;
  }
  return { added, removed };
}
