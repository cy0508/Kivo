import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

/**
 * Notice behaviour, asserted against the source.
 *
 * The failure mode that matters is a message that disappears before it is read:
 * the user's next action depends on knowing something failed.
 */

const ROOT = path.resolve(__dirname, "..");
const src = fs.readFileSync(path.join(ROOT, "src/renderer/src/Toast.tsx"), "utf8");
const app = fs.readFileSync(path.join(ROOT, "src/renderer/src/App.tsx"), "utf8");

describe("toast lifetime", () => {
  it("errors do not auto-dismiss", () => {
    expect(src).toMatch(/error:\s*0,/);
  });

  it("success and info do auto-dismiss", () => {
    expect(src).toMatch(/success:\s*\d{4},/);
    expect(src).toMatch(/info:\s*\d{4},/);
  });

  it("errors are announced assertively", () => {
    // A polite live region can be skipped while the user is typing.
    expect(src).toContain('"assertive"');
    expect(src).toContain('role={item.kind === "error" ? "alert" : "status"}');
  });
});

describe("one notice channel", () => {
  it("the old single-notice banner is gone", () => {
    // It held one message and silently dropped the second.
    expect(app).not.toContain("setNotice");
    expect(app).not.toContain('className="notice"');
  });

  it("the stack is capped", () => {
    expect(app).toContain("slice(-3)");
  });

  it("export success is a success toast", () => {
    expect(app).toMatch(/notify\("success"/);
  });

  it("a failed export is an error toast", () => {
    expect(app).toMatch(/notify\("error", \`导出失败/);
  });
});
