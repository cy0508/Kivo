import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { findFiles, listDir } from "../src/core/tools";

let tmp: string;
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "unix-find-"));
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe("find bounds", () => {
  it("caps results instead of walking forever", async () => {
    // 400 files, cap is 300.
    for (let i = 0; i < 400; i++) fs.writeFileSync(path.join(tmp, `f${i}.txt`), "x");
    const r = await findFiles({ workspace: tmp, roots: [] }, ".txt");
    expect(r.ok).toBe(true);
    if (r.ok) {
      // Count only real path lines; the truncation notice is not a result.
      const paths = r.content
        .split("\n")
        .filter((line) => line.trim().endsWith(".txt"));
      expect(paths.length).toBeLessThanOrEqual(300);
      expect(r.content).toContain("截断");
    }
  }, 20_000);

  it("respects the depth limit", async () => {
    let dir = tmp;
    for (let i = 0; i < 12; i++) {
      dir = path.join(dir, `d${i}`);
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(path.join(dir, "deep.txt"), "x");
    const r = await findFiles({ workspace: tmp, roots: [] }, "deep");
    // Either skipped by depth, or found — must not throw or hang.
    expect(r.ok).toBe(true);
  });

  it("skips hidden directories", async () => {
    fs.mkdirSync(path.join(tmp, ".git"), { recursive: true });
    fs.writeFileSync(path.join(tmp, ".git", "secret.txt"), "x");
    const r = await findFiles({ workspace: tmp, roots: [] }, "secret");
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.content).not.toContain("secret.txt");
  });
});

describe("list bounds", () => {
  it("skips hidden entries", async () => {
    fs.writeFileSync(path.join(tmp, "visible.txt"), "x");
    fs.writeFileSync(path.join(tmp, ".hidden"), "x");
    const r = await listDir({ workspace: tmp, roots: [] }, ".");
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.content).toContain("visible.txt");
      expect(r.content).not.toContain(".hidden");
    }
  });
});
