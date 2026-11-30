import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { runScript } from "../src/core/tools";

/**
 * Script output is untrusted: it comes from a file the model wrote.
 *
 * Two things must hold. Huge output must not be copied into the transcript
 * wholesale, and non-UTF-8 or binary output must not corrupt the tool result.
 */

let tmp: string;
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "unix-out-"));
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

function hasPython(): boolean {
  try {
    const { execFileSync } = require("node:child_process");
    execFileSync("python", ["--version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

describe("script output bounds", () => {
  it("truncates a huge stdout instead of returning megabytes", async () => {
    if (!hasPython()) return;
    fs.writeFileSync(path.join(tmp, "big.py"), "print('x' * 500000)\n");
    const r = await runScript({ workspace: tmp, roots: [] }, "big.py", 20_000);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.content.length).toBeLessThan(40_000);
      expect(r.content).toContain("truncated");
    }
  }, 30_000);

  it("handles non-ASCII output intact", async () => {
    if (!hasPython()) return;
    fs.writeFileSync(path.join(tmp, "cn.py"), "print('中文输出 ✓')\n");
    const r = await runScript({ workspace: tmp, roots: [] }, "cn.py", 20_000);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.content).toContain("中文输出");
  }, 30_000);

  it("reports a non-zero exit with its stderr", async () => {
    if (!hasPython()) return;
    fs.writeFileSync(path.join(tmp, "fail.py"), "import sys; sys.stderr.write('boom'); sys.exit(3)\n");
    const r = await runScript({ workspace: tmp, roots: [] }, "fail.py", 20_000);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error).toContain("3");
      expect(r.error).toContain("boom");
    }
  }, 30_000);

  it("reports a script that produces no output", async () => {
    if (!hasPython()) return;
    fs.writeFileSync(path.join(tmp, "quiet.py"), "pass\n");
    const r = await runScript({ workspace: tmp, roots: [] }, "quiet.py", 20_000);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.content).toContain("no output");
  }, 30_000);
});
