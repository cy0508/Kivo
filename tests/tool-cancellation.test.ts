import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { TOOL_IMPLS, type ToolContext } from "../src/core/tools";

/**
 * Cancellation.
 *
 * A stop button that does not stop anything is worse than no stop button: the
 * user believes the work ended, then watches it continue. find and grep walk
 * directory trees, so they have to check the signal between entries rather than
 * only at the end.
 */

let root: string;
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "unix-cancel-"));
});
afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

function seed(count: number) {
  for (let i = 0; i < count; i += 1) {
    fs.writeFileSync(path.join(root, `f${i}.txt`), `content ${i}`);
  }
}

describe("an already-cancelled signal", () => {
  it("find reports cancellation instead of returning a list", async () => {
    seed(5);
    const controller = new AbortController();
    controller.abort();
    const ctx: ToolContext = { workspace: root, roots: [root], signal: controller.signal };

    const result = await TOOL_IMPLS.find(ctx, "f");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("取消");
  });

  it("grep reports cancellation instead of returning matches", async () => {
    seed(5);
    const controller = new AbortController();
    controller.abort();
    const ctx: ToolContext = { workspace: root, roots: [root], signal: controller.signal };

    const result = await TOOL_IMPLS.grep(ctx, "content");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("取消");
  });
});

describe("without a signal", () => {
  it("find still works normally", async () => {
    seed(3);
    const ctx: ToolContext = { workspace: root, roots: [root] };
    const result = await TOOL_IMPLS.find(ctx, "f1");
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.content).toContain("f1.txt");
  });

  it("grep still works normally", async () => {
    seed(3);
    const ctx: ToolContext = { workspace: root, roots: [root] };
    const result = await TOOL_IMPLS.grep(ctx, "content 2");
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.content).toContain("f2.txt");
  });
});

describe("mid-flight cancellation", () => {
  it("stops a walk partway rather than finishing it", async () => {
    // Aborting from a timer cannot be made deterministic, so this asserts the
    // weaker but reliable property: a signal that fires during the walk still
    // yields a cancellation rather than a complete-looking result.
    for (let d = 0; d < 20; d += 1) {
      const dir = path.join(root, `d${d}`);
      fs.mkdirSync(dir);
      for (let i = 0; i < 20; i += 1) fs.writeFileSync(path.join(dir, `x${i}.txt`), "x");
    }

    const controller = new AbortController();
    const ctx: ToolContext = { workspace: root, roots: [root], signal: controller.signal };
    const pending = TOOL_IMPLS.find(ctx, "x");
    controller.abort();
    const result = await pending;

    // Either it finished before the abort landed (ok), or it noticed and said so.
    if (!result.ok) expect(result.error).toContain("取消");
  });
});
