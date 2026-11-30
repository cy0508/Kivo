import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { moveToTrash, pruneTrash, listTrash, restoreFromTrash } from "../src/core/trash";

/**
 * Deletion that can be undone.
 *
 * `rm -rf` from an agent has no recovery path: one wrong path and a subtree is
 * gone. Moving into a trash directory keeps the operation instant while leaving
 * the bytes recoverable.
 */

let root: string;
let trash: string;
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "unix-trash-"));
  trash = path.join(root, ".trash");
});
afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

function make(name: string, content = "x") {
  const full = path.join(root, name);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content);
  return full;
}

describe("moving to trash", () => {
  it("removes the file from its original location", () => {
    const target = make("a.txt");
    const result = moveToTrash(target, trash);
    expect(result.ok).toBe(true);
    expect(fs.existsSync(target)).toBe(false);
  });

  it("keeps the contents recoverable", () => {
    const target = make("b.txt", "important content");
    const result = moveToTrash(target, trash);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(fs.readFileSync(result.trashPath, "utf8")).toBe("important content");
    }
  });

  it("moves a directory with its whole subtree", () => {
    make("dir/inner/deep.txt", "deep");
    const result = moveToTrash(path.join(root, "dir"), trash);
    expect(result.ok).toBe(true);
    expect(fs.existsSync(path.join(root, "dir"))).toBe(false);
    if (result.ok) {
      expect(fs.existsSync(path.join(result.trashPath, "inner", "deep.txt"))).toBe(true);
    }
  });

  it("does not collide when the same name is deleted twice", () => {
    const a = make("same.txt", "first");
    const first = moveToTrash(a, trash);
    const b = make("same.txt", "second");
    const second = moveToTrash(b, trash);
    expect(first.ok && second.ok).toBe(true);
    if (first.ok && second.ok) expect(first.trashPath).not.toBe(second.trashPath);
  });

  it("reports a failure rather than throwing", () => {
    const result = moveToTrash(path.join(root, "does-not-exist"), trash);
    expect(result.ok).toBe(false);
  });
});

describe("listing", () => {
  it("returns nothing for a missing trash directory", () => {
    expect(listTrash(path.join(root, "nope"))).toEqual([]);
  });

  it("recovers the original name and the deletion time", () => {
    const target = make("report.pdf");
    const moved = moveToTrash(target, trash);
    expect(moved.ok).toBe(true);

    const entries = listTrash(trash);
    expect(entries).toHaveLength(1);
    expect(entries[0]!.original).toBe("report.pdf");
    // A parseable ISO timestamp, not the encoded filename.
    expect(Number.isNaN(Date.parse(entries[0]!.deletedAt))).toBe(false);
  });

  it("lists newest first", () => {
    moveToTrash(make("old.txt"), trash);
    moveToTrash(make("new.txt"), trash);
    const entries = listTrash(trash);
    expect(entries).toHaveLength(2);
    // Same millisecond is possible, so only the ordering contract is asserted.
    expect(entries[0]!.name >= entries[1]!.name).toBe(true);
  });

  it("keeps non-ascii names readable", () => {
    moveToTrash(make("实验数据.csv"), trash);
    expect(listTrash(trash)[0]!.original).toBe("实验数据.csv");
  });
});

describe("pruning", () => {
  it("does nothing below the cap", () => {
    moveToTrash(make("a.txt"), trash);
    expect(pruneTrash(trash, 10)).toBe(0);
    expect(listTrash(trash)).toHaveLength(1);
  });

  it("drops the oldest entries over the cap", () => {
    for (let i = 0; i < 6; i += 1) moveToTrash(make(`f${i}.txt`, String(i)), trash);
    const removed = pruneTrash(trash, 3);
    expect(removed).toBe(3);
    const left = listTrash(trash);
    expect(left).toHaveLength(3);
    // The survivors must be the newest, identified by their original names.
    expect(left.map((e) => e.original).sort()).toEqual(["f3.txt", "f4.txt", "f5.txt"]);
  });
});

describe("restoring", () => {
  it("puts the file back with its contents", () => {
    const target = make("c.txt", "restore me");
    const moved = moveToTrash(target, trash);
    expect(moved.ok).toBe(true);
    if (!moved.ok) return;

    const restored = restoreFromTrash(moved.trashPath, target);
    expect(restored.ok).toBe(true);
    expect(fs.readFileSync(target, "utf8")).toBe("restore me");
  });

  it("refuses to overwrite a file that reappeared there", () => {
    const target = make("d.txt", "original");
    const moved = moveToTrash(target, trash);
    if (!moved.ok) return;

    // Something new now occupies the path; restoring must not destroy it.
    make("d.txt", "newer");
    const restored = restoreFromTrash(moved.trashPath, target);
    expect(restored.ok).toBe(false);
    expect(fs.readFileSync(target, "utf8")).toBe("newer");
  });
});
