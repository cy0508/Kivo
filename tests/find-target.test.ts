import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { TOOL_IMPLS, type ToolContext } from "../src/core/tools";

/**
 * Target handling for find and grep.
 *
 * Both tools take a "target" that may be a directory or a single file. Treating a
 * file as a directory throws ENOTDIR, which the tool reports as "failed" — so a
 * perfectly reasonable request ("does this file match") looks like a broken tool
 * rather than a yes/no answer.
 */

let root: string;
let ctx: ToolContext;
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "unix-target-"));
  ctx = { workspace: root, roots: [root] };
  fs.mkdirSync(path.join(root, "sub"));
  fs.writeFileSync(path.join(root, "notes.md"), "# Notes\nTODO: write\n");
  fs.writeFileSync(path.join(root, "sub", "data.csv"), "a,b\n");
});
afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe("find with a file target", () => {
  it("answers whether the file matches", async () => {
    const result = await TOOL_IMPLS.find(ctx, "notes", "notes.md");
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.content).toContain("notes.md");
  });

  it("answers no rather than failing when it does not match", async () => {
    const result = await TOOL_IMPLS.find(ctx, "zzz", "notes.md");
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.content).toBe("(no matches)");
  });
});

describe("find with a directory target", () => {
  it("walks the tree", async () => {
    const result = await TOOL_IMPLS.find(ctx, ".", ".");
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.content).toContain("notes.md");
      expect(result.content).toContain("data.csv");
    }
  });
});

describe("grep with a file target", () => {
  it("searches one file", async () => {
    const result = await TOOL_IMPLS.grep(ctx, "TODO", "notes.md");
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.content).toContain("TODO");
  });

  it("searches a directory recursively", async () => {
    const result = await TOOL_IMPLS.grep(ctx, "a,b", ".");
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.content).toContain("data.csv");
  });
});

describe("both tools agree on rejection", () => {
  it("refuse a path outside the workspace", async () => {
    const outside = path.join(os.tmpdir(), "outside-" + Date.now() + ".txt");
    fs.writeFileSync(outside, "x");
    expect((await TOOL_IMPLS.find(ctx, "x", outside)).ok).toBe(false);
    expect((await TOOL_IMPLS.grep(ctx, "x", outside)).ok).toBe(false);
    fs.rmSync(outside, { force: true });
  });
});
