import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { splitMarkdownBlocks } from "../src/renderer/src/markdownBlocks";

/**
 * Streaming markdown splitting.
 *
 * The invariant that matters most is the last assertion in the first block: the
 * pieces must join back to exactly the input. A splitter that is merely
 * "conservative" but loses a newline corrupts the reply, which is worse than
 * being slow.
 */

/** The pieces must reconstruct the input byte for byte. */
function rejoin(blocks: string[]): string {
  return blocks.join("");
}

describe("splitting", () => {
  it("splits at blank lines before top-level blocks", () => {
    const md = "# Title\n\nParagraph one.\n\nParagraph two.";
    const blocks = splitMarkdownBlocks(md);
    expect(blocks.length).toBeGreaterThan(1);
    expect(rejoin(blocks)).toBe(md);
  });

  it("always reconstructs the input exactly", () => {
    const cases = [
      "# A\n\nText\n\n## B\n\nMore text\n",
      "```js\nconst a = 1;\n```\n\nAfter.",
      "- one\n- two\n\nNew para.",
      "1. first\n2. second\n\nAfter list.",
      "> quote\n\nAfter quote.",
      "Plain single block with no splits.",
      "",
    ];
    for (const md of cases) {
      expect(rejoin(splitMarkdownBlocks(md)), JSON.stringify(md)).toBe(md);
    }
  });
});

describe("never splits inside", () => {
  it("a code fence containing blank lines", () => {
    // Splitting here would cut the fence in half and both halves would render
    // as broken blocks.
    const md = "Before.\n\n```js\nconst a = 1;\n\nconst b = 2;\n```\n\nAfter.";
    const blocks = splitMarkdownBlocks(md);
    const fenceBlock = blocks.find((b) => b.includes("const a = 1;"))!;
    expect(fenceBlock).toContain("const b = 2;");
  });

  it("a tilde fence, and only closes on a matching marker", () => {
    const md = "~~~\ncode\n\nmore code\n~~~\n\nafter";
    const blocks = splitMarkdownBlocks(md);
    const fenceBlock = blocks.find((b) => b.includes("code"))!;
    expect(fenceBlock).toContain("more code");
  });

  it("a list", () => {
    // A blank line inside a loose list must not split it: the two halves would
    // render as separate lists.
    const md = "- one\n\n- two\n\n- three";
    const blocks = splitMarkdownBlocks(md);
    expect(blocks.length).toBe(1);
  });

  it("an indented continuation", () => {
    const md = "A paragraph.\n\n    indented code\n\n    more indented";
    expect(splitMarkdownBlocks(md).length).toBe(1);
  });

  it("a $$ math block", () => {
    const md = "$$\na = b\n\nc = d\n$$\n\nafter";
    const blocks = splitMarkdownBlocks(md);
    const mathBlock = blocks.find((b) => b.includes("a = b"))!;
    expect(mathBlock).toContain("c = d");
  });

  it("raw HTML that wraps blank lines", () => {
    // <details> and friends legitimately contain blank lines; splitting turns
    // them into two broken fragments.
    const md = "<details>\n\ninside\n\ninside too\n\n</details>";
    expect(splitMarkdownBlocks(md).length).toBe(1);
  });

  it("a tag-like word inside inline code is not raw HTML", () => {
    // Otherwise one `<div>` in backticks would disable splitting for the whole
    // rest of the document - a silent, permanent performance regression.
    const md = "Use `<div>` here.\n\nSecond paragraph.\n\nThird.";
    expect(splitMarkdownBlocks(md).length).toBeGreaterThan(1);
  });
});

describe("front matter", () => {
  it("leaves a document with front matter whole", () => {
    // Splitting front matter from the body turns the delimiter into a rule.
    const md = "---\ntitle: x\n---\n\nBody.";
    expect(splitMarkdownBlocks(md)).toEqual([md]);
  });
});

describe("block count", () => {
  it("keeps a simple message to one block", () => {
    // Splitting costs a parse per block; a one-paragraph reply must not pay it.
    expect(splitMarkdownBlocks("Just one line.").length).toBe(1);
  });
});

describe("markdown body", () => {
  const src = fs.readFileSync(
    path.resolve(__dirname, "../src/renderer/src/MarkdownBody.tsx"),
    "utf8",
  );

  it("splits only while streaming", () => {
    // A finished message is one block; splitting it would only add boundaries.
    expect(src).toMatch(/streaming \? splitMarkdownBlocks\(text\) : \[text\]/);
  });

  it("gives a code fence a language label and a copy button", () => {
    // Copying by hand-selecting is the most common friction in reading an answer.
    expect(src).toContain("md-code-lang");
    expect(src).toContain("md-code-action");
    expect(src).toMatch(/lang \|\| "text"/);
  });

  it("wraps a table so a wide one cannot widen the transcript", () => {
    expect(src).toContain("md-table-frame");
    expect(src).toContain("md-table-wrap");
  });

  it("keeps inline code inline", () => {
    // A fence either declares a language or spans lines; a bare `x` must not
    // become a block with a header.
    expect(src).toMatch(/markdown-inline-code/);
  });

  it("reserves room for wide ordered-list markers", () => {
    expect(src).toContain("--ol-marker-digits");
  });
});
