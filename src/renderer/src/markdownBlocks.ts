const FENCE = /^ {0,3}(`{3,}|~{3,})/;
const LIST_ITEM = /^(?:[*+-]|\d{1,9}[.)])(?:[ \t]|$)/;
const HTML_TAG = /<[A-Za-z!/?]/;
const INLINE_CODE = /`[^`]*`/g;

/**
 * Split markdown into independently parseable blocks.
 *
 * Ported from PI-Web’s lib/markdown-blocks. The problem it solves is real and
 * measurable: re-parsing the whole reply on every streaming chunk is quadratic,
 * so a long answer gets slower the longer it gets. Splitting lets finished blocks
 * keep their parse and only re-parse the tail.
 *
 * A split only goes after a blank line, before a line that starts at column 0 and
 * is not a list item. That is deliberately conservative:
 *
 *   - never inside a code fence or a `$$` math block
 *   - never inside a loose list or an indented continuation
 *   - never after raw HTML, which may wrap blank lines (`<details>`, an inline
 *     `<b>` left open)
 *   - never in a document that opens with front matter
 *
 * A miss only makes a block larger, or transiently renders one block apart while
 * streaming. The finished message is rendered whole, so the cost of being wrong
 * is a slightly worse streaming experience, never a wrong result.
 */
export function splitMarkdownBlocks(markdown: string): string[] {
  const lines = markdown.split("\n");
  if (/^---[ \t]*\r?$/.test(lines[0] ?? "")) return [markdown];

  const blocks: string[] = [];
  let current: string[] = [];
  let fence: { marker: string; size: number } | null = null;
  let inMath = false;
  let rawHtml = false;
  let afterBlank = false;

  for (const line of lines) {
    const blank = line.trim() === "";
    if (
      afterBlank &&
      !blank &&
      !fence &&
      !inMath &&
      !rawHtml &&
      current.length > 0 &&
      !/^[ \t]/.test(line) &&
      !LIST_ITEM.test(line)
    ) {
      // A trailing newline keeps the pieces joined exactly equal to the input.
      blocks.push(current.join("\n") + "\n");
      current = [];
    }
    current.push(line);

    const fenceMatch = line.match(FENCE);
    if (fenceMatch) {
      const marker = fenceMatch[1]![0]!;
      const size = fenceMatch[1]!.length;
      if (!fence) fence = { marker, size };
      else if (marker === fence.marker && size >= fence.size) fence = null;
    } else if (!fence) {
      // Inline code is stripped first so a tag-looking word inside backticks does
      // not switch the whole rest of the document into raw-HTML mode.
      const prose = line.replace(INLINE_CODE, "");
      if (HTML_TAG.test(prose)) rawHtml = true;
      if ((prose.match(/\$\$/g)?.length ?? 0) % 2 === 1) inMath = !inMath;
    }
    afterBlank = blank;
  }

  blocks.push(current.join("\n"));
  return blocks;
}
