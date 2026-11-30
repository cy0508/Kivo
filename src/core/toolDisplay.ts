/**
 * Presentation helpers for tool results.
 *
 * Kept out of the component so the truncation rules can be tested without a DOM,
 * and so the same rules apply wherever a tool outcome is shown.
 */

/** Longest error excerpt shown while a tool row is collapsed. */
export const ERROR_HEADLINE_MAX = 120;

/**
 * First non-empty line of a tool error, trimmed to one row.
 *
 * Tool errors start with the actionable part ("path rejected: …", "文件过大…"),
 * so the first line is the right excerpt — a stack trace below it would push the
 * reason off screen.
 */
export function errorHeadline(output: string | undefined, max = ERROR_HEADLINE_MAX): string | null {
  if (!output) return null;
  const line = output.split(/\r?\n/).find((l) => l.trim().length > 0);
  if (!line) return null;
  const text = line.trim();
  return text.length > max ? text.slice(0, max) + "…" : text;
}
