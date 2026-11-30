import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { runScript } from "../src/core/tools";

/**
 * Output flooding.
 *
 * A model-written script can print without bound. The collector must stop
 * appending rather than growing a string until the process dies — a crash here
 * takes the whole app down with it.
 */

let tmp: string;
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "unix-flood-"));
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

function hasPython(): boolean {
  try {
    require("node:child_process").execFileSync("python", ["--version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

describe("flooding output", () => {
  it("caps the result and says it was truncated", async () => {
    if (!hasPython()) return;
    // ~20MB of output: well past the 1MB capture cap.
    fs.writeFileSync(
      path.join(tmp, "flood.py"),
      "import sys\nfor _ in range(20000): sys.stdout.write('x' * 1000)\n",
    );
    const r = await runScript({ workspace: tmp, roots: [] }, "flood.py", 30_000);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.content.length).toBeLessThan(60_000);
      expect(r.content).toMatch(/截断|truncated/);
    }
  }, 60_000);

  it("does not crash on output with no newlines", async () => {
    if (!hasPython()) return;
    fs.writeFileSync(
      path.join(tmp, "one-line.py"),
      "import sys\nsys.stdout.write('y' * 2000000)\n",
    );
    const r = await runScript({ workspace: tmp, roots: [] }, "one-line.py", 30_000);
    expect(r.ok).toBe(true);
  }, 60_000);
});
