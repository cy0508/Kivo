import { describe, expect, it } from "vitest";
import { filesFromClipboard } from "../src/renderer/src/attachmentFiles";

describe("clipboard file attachments", () => {
  const first = { name: "paper.pdf" } as File;
  const second = { name: "notes.txt" } as File;

  it("uses the clipboard file list when available", () => {
    expect(filesFromClipboard({ files: [first] })).toEqual([first]);
  });

  it("merges both clipboard file sources without duplicating the same File", () => {
    expect(filesFromClipboard({
      files: [first],
      items: [{ kind: "file", getAsFile: () => first }, { kind: "file", getAsFile: () => second }],
    })).toEqual([first, second]);
  });

  it("falls back to file clipboard items", () => {
    expect(filesFromClipboard({
      files: [],
      items: [
        { kind: "string", getAsFile: () => null },
        { kind: "file", getAsFile: () => first },
        { kind: "file", getAsFile: () => second },
      ],
    })).toEqual([first, second]);
  });

  it("ignores clipboard text", () => {
    expect(filesFromClipboard({ files: [], items: [{ kind: "string", getAsFile: () => null }] })).toEqual([]);
  });
});
