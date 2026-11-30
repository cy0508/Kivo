import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

/**
 * Build preflight.
 *
 * The installer build failed once because the drive had 0.4 GB free and NSIS
 * wrote a truncated payload. The symptom (app exits on launch, no message)
 * pointed nowhere near disk space, so the check has to be explicit and loud.
 */

const SCRIPT = path.resolve(__dirname, "../scripts/preflight.mjs");
const src = fs.readFileSync(SCRIPT, "utf8");

describe("preflight script", () => {
  it("exists and is plain ESM", () => {
    expect(fs.existsSync(SCRIPT)).toBe(true);
    expect(src).toMatch(/^#!\/usr\/bin\/env node/);
  });

  it("requires a meaningful amount of free space", () => {
    expect(src).toMatch(/REQUIRED_FREE_BYTES/);
    const match = src.match(/REQUIRED_FREE_BYTES\s*=\s*(\d+)\s*\*\s*1024/);
    expect(match, "threshold should be expressed in GB").toBeTruthy();
    expect(Number(match![1])).toBeGreaterThanOrEqual(2);
  });

  it("names the cleanup paths so the message is actionable", () => {
    expect(src).toMatch(/electron/);
    expect(src).toMatch(/npm-cache/);
    expect(src).toMatch(/TEMP/);
  });

  it("explains the misleading symptom", () => {
    // Without this line the next person re-debugs the packaging config.
    expect(src).toMatch(/启动即退|无窗口|与配置无关/);
  });

  it("exits non-zero when space is short", () => {
    expect(src).toMatch(/process\.exit\(1\)/);
  });

  it("passes on a machine with room", () => {
    const out = execFileSync("node", [SCRIPT], { encoding: "utf8" });
    expect(out).toMatch(/通过/);
  }, 30_000);
});
