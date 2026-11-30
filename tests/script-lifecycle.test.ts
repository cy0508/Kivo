import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { TOOL_IMPLS, type ToolContext } from "../src/core/tools";

/**
 * Script lifecycle.
 *
 * `run_script` is the one tool that spawns a process, so it is the one place where
 * a bug leaks something that outlives the turn. These tests check the exit paths a
 * user actually hits: a script that never ends, and a turn the user stops.
 */

let root: string;
let ctx: ToolContext;
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "unix-script-"));
  ctx = { workspace: root, roots: [root] };
});
afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

function write(name: string, body: string) {
  const full = path.join(root, name);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, body);
  return name;
}

/** True when a process with this marker still exists (Windows + POSIX). */
function processAlive(marker: string): boolean {
  try {
    if (process.platform === "win32") {
      const out = execFileSync(
        "powershell",
        ["-NoProfile", "-Command", `(Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*${marker}*' }).Count`],
        { encoding: "utf8" },
      );
      return Number(out.trim()) > 0;
    }
    const out = execFileSync("sh", ["-c", `ps aux | grep -c '${marker}' || true`], { encoding: "utf8" });
    return Number(out.trim()) > 1;
  } catch {
    return false;
  }
}

describe("run_script", () => {
  it("returns the script's stdout", async () => {
    write("hello.py", "print('hello from python')");
    const result = await TOOL_IMPLS["bash:python"](ctx, "hello.py");
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.content).toContain("hello from python");
  }, 30_000);

  it("reports a non-zero exit as an error, not a success", async () => {
    write("boom.py", "raise SystemExit(3)");
    const result = await TOOL_IMPLS["bash:python"](ctx, "boom.py");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("exit 3");
  }, 30_000);

  it("kills a script that never finishes and says so", async () => {
    write("spin.py", "while True:\n    pass\n");
    const started = Date.now();
    const result = await TOOL_IMPLS["bash:python"](ctx, "spin.py", 1200);
    const elapsed = Date.now() - started;

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("被终止");
    // The timeout must actually fire rather than the test hanging.
    expect(elapsed).toBeLessThan(15_000);
  }, 30_000);

  it("stops the script when the turn is aborted", async () => {
    const marker = "unix_abort_marker_" + Math.random().toString(36).slice(2, 8);
    // The child prints the marker then sleeps; the marker lets us check afterwards
    // that nothing survived.
    write("sleeper.py", `import time\nprint("${marker}", flush=True)\ntime.sleep(30)\n`);

    const controller = new AbortController();
    const pending = TOOL_IMPLS["bash:python"]({ ...ctx, signal: controller.signal }, "sleeper.py", 25_000);

    // Give the interpreter time to start, then abort.
    await new Promise((r) => setTimeout(r, 1500));
    controller.abort();

    const result = await pending;
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("中止");

    // The process must be gone, not merely detached.
    await new Promise((r) => setTimeout(r, 800));
    expect(processAlive(marker)).toBe(false);
  }, 40_000);

  it("refuses a script outside the workspace", async () => {
    const outside = path.join(os.tmpdir(), "outside-" + Date.now() + ".py");
    fs.writeFileSync(outside, "print(1)");
    const result = await TOOL_IMPLS["bash:python"](ctx, outside);
    expect(result.ok).toBe(false);
    fs.rmSync(outside, { force: true });
  });

  it("refuses a non-interpreter extension", async () => {
    write("run.sh", "echo hi");
    const result = await TOOL_IMPLS["bash:python"](ctx, "run.sh");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain(".py");
  });
});
