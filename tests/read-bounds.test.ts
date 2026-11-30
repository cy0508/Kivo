import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { readFile, editFile, writeFile } from "../src/core/tools";

/**
 * Large-file behaviour.
 *
 * A student pointing the assistant at a 200MB log must not freeze the app while
 * Node tries to hold the whole thing in a string. The read tool has a size cap;
 * these tests pin what the user actually sees at that boundary.
 */

let tmp: string;
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "unix-big-"));
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

const ctx = () => ({ workspace: tmp, roots: [] as string[] });

describe("read size cap", () => {
  it("refuses a file above the cap with an actionable message", async () => {
    const file = path.join(tmp, "huge.txt");
    fs.writeFileSync(file, "x".repeat(500_000));
    const r = await readFile(ctx(), "huge.txt");
    expect(r.ok).toBe(false);
    if (!r.ok) {
      // The message has to tell the model what to do instead.
      expect(r.error).toMatch(/过大|large|size/i);
    }
  });

  it("reads a file just under the cap", async () => {
    const file = path.join(tmp, "ok.txt");
    fs.writeFileSync(file, "y".repeat(300_000));
    const r = await readFile(ctx(), "ok.txt");
    expect(r.ok).toBe(true);
  });

  it("reports the actual size so the model can decide", async () => {
    const file = path.join(tmp, "big.txt");
    fs.writeFileSync(file, "z".repeat(500_000));
    const r = await readFile(ctx(), "big.txt");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/\d/);
  });
});

describe("edit on a large file", () => {
  it("refuses rather than loading everything into memory", async () => {
    const file = path.join(tmp, "big-edit.txt");
    fs.writeFileSync(file, "x".repeat(500_000));
    const r = await editFile(ctx(), "big-edit.txt", "x", "y");
    expect(r.ok).toBe(false);
  });
});

describe("write does not preload the target", () => {
  it("overwrites a large file without reading it first", async () => {
    const file = path.join(tmp, "over.txt");
    fs.writeFileSync(file, "x".repeat(500_000));
    const started = Date.now();
    const r = await writeFile(ctx(), "over.txt", "small");
    expect(r.ok).toBe(true);
    expect(Date.now() - started).toBeLessThan(2000);
    expect(fs.readFileSync(file, "utf8")).toBe("small");
  });
});
