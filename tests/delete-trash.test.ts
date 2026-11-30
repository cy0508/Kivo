import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { TOOL_IMPLS, type ToolContext } from "../src/core/tools";
import { listTrash, restoreFromTrash } from "../src/core/trash";

/**
 * The delete tool and the trash, end to end.
 *
 * The unit tests cover the trash itself. This covers the contract the model sees:
 * delete removes the file from the workspace, says it is recoverable, and the
 * bytes are actually still there.
 */

let root: string;
let trash: string;
let ctx: ToolContext;
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "unix-del-"));
  trash = path.join(root, ".trash");
  ctx = { workspace: root, roots: [root], trashDir: trash };
});
afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe("delete with a trash directory", () => {
  it("removes the file from the workspace", async () => {
    fs.writeFileSync(path.join(root, "a.txt"), "x");
    const result = await TOOL_IMPLS.delete(ctx, "a.txt");
    expect(result.ok).toBe(true);
    expect(fs.existsSync(path.join(root, "a.txt"))).toBe(false);
  });

  it("says the file can be recovered", async () => {
    // The model repeats this back to the user, so it has to be true and present.
    fs.writeFileSync(path.join(root, "b.txt"), "x");
    const result = await TOOL_IMPLS.delete(ctx, "b.txt");
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.content).toContain("回收站");
  });

  it("the bytes survive and can be restored", async () => {
    fs.writeFileSync(path.join(root, "c.txt"), "keep me");
    await TOOL_IMPLS.delete(ctx, "c.txt");

    const entries = listTrash(trash);
    expect(entries).toHaveLength(1);
    expect(entries[0]!.original).toBe("c.txt");

    const restored = restoreFromTrash(entries[0]!.path, path.join(root, "c.txt"));
    expect(restored.ok).toBe(true);
    expect(fs.readFileSync(path.join(root, "c.txt"), "utf8")).toBe("keep me");
  });

  it("handles a directory tree", async () => {
    fs.mkdirSync(path.join(root, "dir", "sub"), { recursive: true });
    fs.writeFileSync(path.join(root, "dir", "sub", "f.txt"), "deep");
    const result = await TOOL_IMPLS.delete(ctx, "dir");
    expect(result.ok).toBe(true);
    expect(fs.existsSync(path.join(root, "dir"))).toBe(false);
    expect(listTrash(trash)).toHaveLength(1);
  });

  it("still rejects a path outside the workspace", async () => {
    const result = await TOOL_IMPLS.delete(ctx, "../../etc/passwd");
    expect(result.ok).toBe(false);
  });

  it("never deletes the workspace root", async () => {
    const result = await TOOL_IMPLS.delete(ctx, ".");
    expect(result.ok).toBe(false);
    expect(fs.existsSync(root)).toBe(true);
  });
});

describe("delete without a trash directory", () => {
  it("falls back to a real delete so the tool still works", async () => {
    const bare: ToolContext = { workspace: root, roots: [root] };
    fs.writeFileSync(path.join(root, "d.txt"), "x");
    const result = await TOOL_IMPLS.delete(bare, "d.txt");
    expect(result.ok).toBe(true);
    expect(fs.existsSync(path.join(root, "d.txt"))).toBe(false);
  });

  it("also protects the workspace root without a trash directory", async () => {
    const bare: ToolContext = { workspace: root, roots: [root] };
    const result = await TOOL_IMPLS.delete(bare, ".");
    expect(result.ok).toBe(false);
    expect(fs.existsSync(root)).toBe(true);
  });
});
