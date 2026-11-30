import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { listDir } from "../src/core/tools";

/**
 * Directory listing bounds.
 *
 * A student pointing the assistant at a folder with 5000 files must not get a
 * 5000-line tool result injected into the model's context — that alone can blow
 * the context window and costs money on every subsequent turn.
 */

let tmp: string;
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "unix-ls-"));
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

const ctx = () => ({ workspace: tmp, roots: [] as string[] });

describe("listDir bounds", () => {
  it("caps a huge directory and says so", async () => {
    for (let i = 0; i < 800; i++) fs.writeFileSync(path.join(tmp, `f${i}.txt`), "");
    const r = await listDir(ctx(), ".");
    expect(r.ok).toBe(true);
    if (r.ok) {
      const lines = r.content.split("\n").filter((l) => l.trim());
      expect(lines.length).toBeLessThanOrEqual(201);
      expect(r.content).toMatch(/还有|truncated|更多/);
    }
  }, 30_000);

  it("lists a normal directory completely", async () => {
    fs.writeFileSync(path.join(tmp, "a.txt"), "");
    fs.mkdirSync(path.join(tmp, "sub"));
    const r = await listDir(ctx(), ".");
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.content).toContain("a.txt");
      expect(r.content).toContain("sub/");
      expect(r.content).not.toMatch(/还有|truncated/);
    }
  });

  it("marks directories with a trailing slash", async () => {
    fs.mkdirSync(path.join(tmp, "dir"));
    const r = await listDir(ctx(), ".");
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.content).toContain("dir/");
  });

  it("reports a missing directory as an error", async () => {
    const r = await listDir(ctx(), "nope");
    expect(r.ok).toBe(false);
  });
});
