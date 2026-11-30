import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { grepFiles } from "../src/core/tools";

/**
 * Grep result shape.
 *
 * Results are read by a model, so they have to be interpretable: which file, how
 * many hits, and whether the list was cut short. A flat list that spends its
 * entire budget on one file hides the fact that other files matched at all.
 */

let tmp: string;
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "unix-go-"));
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

const ctx = () => ({ workspace: tmp, roots: [] as string[] });

describe("grep across files", () => {
  it("groups hits by file so every matching file appears", async () => {
    // One file with many hits, one with a single hit. Both must be visible.
    fs.writeFileSync(
      path.join(tmp, "noisy.txt"),
      Array.from({ length: 50 }, () => "needle here").join("\n"),
    );
    fs.writeFileSync(path.join(tmp, "quiet.txt"), "one needle only");

    const r = await grepFiles(ctx(), "needle");
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.content).toContain("quiet.txt");
      expect(r.content).toContain("noisy.txt");
    }
  });

  it("reports the file and line for each hit", async () => {
    fs.writeFileSync(path.join(tmp, "a.txt"), "first\nsecond needle\nthird");
    const r = await grepFiles(ctx(), "needle");
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.content).toMatch(/a\.txt:2/);
    }
  });

  it("says (no matches) rather than returning an empty string", async () => {
    fs.writeFileSync(path.join(tmp, "a.txt"), "nothing here");
    const r = await grepFiles(ctx(), "absent");
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.content).toContain("no matches");
  });

  it("does not exceed the hit cap", async () => {
    fs.writeFileSync(
      path.join(tmp, "many.txt"),
      Array.from({ length: 500 }, (_, i) => `needle ${i}`).join("\n"),
    );
    const r = await grepFiles(ctx(), "needle");
    expect(r.ok).toBe(true);
    if (r.ok) {
      const hits = r.content.split("\n").filter((l) => l.includes("many.txt:"));
      expect(hits.length).toBeLessThanOrEqual(201);
    }
  });
});
