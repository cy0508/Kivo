import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { writeFile, readFile } from "../src/core/tools";

/**
 * A student's file is often open in Excel or Word. Writing then fails with
 * EBUSY/EPERM. The tool must report that as a normal error the model can act on
 * ("close the file"), not crash the turn.
 */

let tmp: string;
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "unix-lock-"));
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe("locked targets", () => {
  it("reports a write to an unwritable path as an error, not a throw", async () => {
    const ctx = { workspace: tmp, roots: [] as string[] };
    // A directory where a file is expected triggers EISDIR on write.
    fs.mkdirSync(path.join(tmp, "occupied.txt"));
    const r = await writeFile(ctx, "occupied.txt", "data");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("write failed");
  });

  it("reports reading a directory as an error", async () => {
    const ctx = { workspace: tmp, roots: [] as string[] };
    fs.mkdirSync(path.join(tmp, "adir"));
    const r = await readFile(ctx, "adir");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("directory");
  });

  it("reports reading a missing file as an error", async () => {
    const ctx = { workspace: tmp, roots: [] as string[] };
    const r = await readFile(ctx, "nope.txt");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("read failed");
  });

  it("reports writing into a path whose parent is a file", async () => {
    const ctx = { workspace: tmp, roots: [] as string[] };
    fs.writeFileSync(path.join(tmp, "blocker"), "x");
    const r = await writeFile(ctx, "blocker/child.txt", "data");
    expect(r.ok).toBe(false);
  });
});
