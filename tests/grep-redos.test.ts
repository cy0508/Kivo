import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { TOOL_IMPLS, type ToolContext } from "../src/core/tools";

/**
 * grep must not be freezable by its pattern.
 *
 * The measured baseline is ~22 seconds for `(a+)+$` against 28 characters. This
 * asserts wall-clock time, because the point is that the call returns at all — a
 * content assertion would pass even if it took a minute.
 */

let root: string;
let ctx: ToolContext;
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "unix-redos-"));
  ctx = { workspace: root, roots: [root] };
});
afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe("grep pattern safety", () => {
  it("refuses a catastrophic pattern instead of hanging", async () => {
    // A file full of 'a' is exactly the input that explodes this pattern.
    fs.writeFileSync(path.join(root, "a.txt"), "a".repeat(200) + "!");

    const started = Date.now();
    const result = await TOOL_IMPLS.grep(ctx, "(a+)+$", "a.txt");
    const elapsed = Date.now() - started;

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("回溯");
    // Must return immediately, not after tens of seconds.
    expect(elapsed).toBeLessThan(1000);
  }, 20_000);

  it("still searches normally with a safe pattern", async () => {
    fs.writeFileSync(path.join(root, "b.txt"), "TODO: fix\nDONE: shipped\n");
    const result = await TOOL_IMPLS.grep(ctx, "TODO", "b.txt");
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.content).toContain("TODO");
  }, 20_000);

  it("refuses before reading any file", async () => {
    // The guard runs on the pattern alone, so a dangerous search costs nothing
    // even when the workspace is large.
    const started = Date.now();
    await TOOL_IMPLS.grep(ctx, "(\\w+)*x", ".");
    expect(Date.now() - started).toBeLessThan(500);
  }, 20_000);
});
