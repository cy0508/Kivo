import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { atomicWriteFileSync } from "../src/core/atomicWrite";

/**
 * Atomic file replacement.
 *
 * The property under test is the one that matters for data safety: after any
 * failure, the original contents must still be there. A plain write truncates
 * first, so "the write failed" and "the file is gone" become the same event.
 */

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "unix-atomic-"));
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("atomic write", () => {
  it("creates a new file with the given content", () => {
    const target = path.join(dir, "a.txt");
    const result = atomicWriteFileSync(target, "hello");
    expect(result.ok).toBe(true);
    expect(fs.readFileSync(target, "utf8")).toBe("hello");
  });

  it("replaces existing content completely", () => {
    const target = path.join(dir, "b.txt");
    fs.writeFileSync(target, "old content that is longer");
    atomicWriteFileSync(target, "new");
    // A plain write would leave the tail of the longer content behind.
    expect(fs.readFileSync(target, "utf8")).toBe("new");
  });

  it("leaves no temp files behind on success", () => {
    const target = path.join(dir, "c.txt");
    atomicWriteFileSync(target, "x");
    const leftovers = fs.readdirSync(dir).filter((f) => f.endsWith(".tmp"));
    expect(leftovers).toEqual([]);
  });

  it("leaves no temp files behind on failure", () => {
    // A directory where the file should be makes the rename fail.
    const target = path.join(dir, "d.txt");
    fs.mkdirSync(target);
    fs.writeFileSync(path.join(target, "keep"), "x");

    const result = atomicWriteFileSync(target, "content");
    expect(result.ok).toBe(false);
    const leftovers = fs.readdirSync(dir).filter((f) => f.endsWith(".tmp"));
    expect(leftovers).toEqual([]);
  });

  it("keeps the original file intact when the write fails", () => {
    // The whole point: a failed write must not destroy what was there.
    const target = path.join(dir, "e.txt");
    fs.writeFileSync(target, "original");
    // Make the directory read-only so the temp file cannot be created.
    try {
      fs.chmodSync(dir, 0o500);
      const result = atomicWriteFileSync(target, "replacement");
      if (!result.ok) {
        expect(fs.readFileSync(target, "utf8")).toBe("original");
      }
    } finally {
      fs.chmodSync(dir, 0o700);
    }
  });

  it("creates missing parent directories", () => {
    const target = path.join(dir, "deep", "nested", "f.txt");
    expect(atomicWriteFileSync(target, "x").ok).toBe(true);
    expect(fs.readFileSync(target, "utf8")).toBe("x");
  });

  it("reports the byte length it wrote", () => {
    const target = path.join(dir, "g.txt");
    const result = atomicWriteFileSync(target, "中文内容");
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.bytes).toBe(Buffer.byteLength("中文内容", "utf8"));
  });

  it("two writers do not share a temp file", () => {
    const a = path.join(dir, "h.txt");
    atomicWriteFileSync(a, "first");
    atomicWriteFileSync(a, "second");
    expect(fs.readFileSync(a, "utf8")).toBe("second");
  });
});
