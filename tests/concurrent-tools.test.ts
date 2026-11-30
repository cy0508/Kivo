import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { writeFile, readFile, editFile } from "../src/core/tools";

/**
 * pi's default tool execution mode is "parallel": several tool calls from one
 * assistant message can run concurrently. Writes to the same file therefore have
 * to settle deterministically, or the file ends up with interleaved content.
 */

let tmp: string;
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "unix-par-"));
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe("concurrent writes", () => {
  it("ends with exactly one complete payload, never a blend", async () => {
    const ctx = { workspace: tmp, roots: [] as string[] };
    const payloads = Array.from({ length: 8 }, (_, i) => `payload-${i}-${"x".repeat(2000)}`);

    await Promise.all(payloads.map((content) => writeFile(ctx, "race.txt", content)));

    const final = fs.readFileSync(path.join(tmp, "race.txt"), "utf8");
    // Whatever won, the file must equal one payload exactly.
    expect(payloads).toContain(final);
  });

  it("concurrent reads of the same file all succeed", async () => {
    const ctx = { workspace: tmp, roots: [] as string[] };
    await writeFile(ctx, "shared.txt", "hello");
    const results = await Promise.all(
      Array.from({ length: 10 }, () => readFile(ctx, "shared.txt")),
    );
    for (const r of results) {
      expect(r.ok).toBe(true);
      if (r.ok) expect(r.content).toBe("hello");
    }
  });

  it("a failed edit leaves the file untouched", async () => {
    const ctx = { workspace: tmp, roots: [] as string[] };
    await writeFile(ctx, "keep.txt", "original");
    const r = await editFile(ctx, "keep.txt", "not-present", "x");
    expect(r.ok).toBe(false);
    expect(fs.readFileSync(path.join(tmp, "keep.txt"), "utf8")).toBe("original");
  });
});
