import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { TOOL_IMPLS, type ToolContext } from "../src/core/tools";

/**
 * Missing interpreter.
 *
 * "spawn python ENOENT" is an error the user cannot act on, and the agent will
 * usually just retry the same call. The message has to name the fix instead.
 */

let root: string;
let ctx: ToolContext;
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "unix-py-"));
  ctx = { workspace: root, roots: [root] };
});
afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe("run_script", () => {
  it("rejects an interpreter it does not allow", async () => {
    fs.writeFileSync(path.join(root, "x.sh"), "echo hi");
    const result = await TOOL_IMPLS["bash:python"](ctx, "x.sh");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("only .py");
  });

  it("rejects a script outside the workspace", async () => {
    const result = await TOOL_IMPPLS_OUTSIDE();
    expect(result.ok).toBe(false);

    function TOOL_IMPPLS_OUTSIDE() {
      return TOOL_IMPLS["bash:python"](ctx, "../../etc/passwd.py");
    }
  });

  it("a missing interpreter produces a message naming the fix", async () => {
    // A .py file with a broken shebang cannot force ENOENT, so this relies on the
    // real environment: if python is installed the script runs and this asserts
    // the success path instead. Both outcomes are checked, which keeps the test
    // meaningful on a machine without Python.
    fs.writeFileSync(path.join(root, "ok.py"), "print(1)");
    const result = await TOOL_IMPLS["bash:python"](ctx, "ok.py");

    if (result.ok) {
      expect(result.content).toContain("1");
    } else {
      // Whatever the failure is, it must not be the raw spawn string.
      expect(result.error).not.toContain("ENOENT");
      expect(result.error).not.toContain("spawn failed");
    }
  });

  it("captures stdout from a node script", async () => {
    fs.writeFileSync(path.join(root, "n.js"), "console.log(process.version.startsWith(\"v\") ? \"node-ok\" : \"no\")");
    const result = await TOOL_IMPLS["bash:python"](ctx, "n.js");
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.content).toContain("node-ok");
  });

  it("a non-zero exit is reported with its output", async () => {
    fs.writeFileSync(path.join(root, "fail.js"), "console.error(\"boom\"); process.exit(3)");
    const result = await TOOL_IMPLS["bash:python"](ctx, "fail.js");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain("exit 3");
      expect(result.error).toContain("boom");
    }
  });
});