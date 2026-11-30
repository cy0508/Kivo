import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { FONT_STACK } from "../src/core/themes";

const ROOT = path.resolve(__dirname, "..");
const layout = fs.readFileSync(path.join(ROOT, "src/renderer/src/layout.css"), "utf8");
const themes = fs.readFileSync(path.join(ROOT, "src/renderer/src/themes.css"), "utf8");

describe("chat presentation", () => {
  it("puts the user bubble on the right while keeping text readable inside it", () => {
    expect(layout).toMatch(/\.msg\.user\s*\{[^}]*align-items:\s*flex-end/s);
    expect(layout).toMatch(/\.msg\.user\s+\.msg-body\s*\{[^}]*text-align:\s*left/s);
    expect(layout).toMatch(/\.user-body\s*\{[^}]*align-self:\s*flex-end/s);
    expect(layout).toMatch(/\.user-body\s*\{[^}]*background:\s*var\(--ds-bg-(?:tertiary|active)\)/s);
  });

  it("uses a Codex-like system UI font stack with readable CJK fallbacks", () => {
    expect(FONT_STACK.sans).not.toMatch(/YouYuan|幼圆/);
    expect(FONT_STACK.sans).toContain("Segoe UI");
    expect(FONT_STACK.sans).toContain("Microsoft YaHei UI");
    expect(FONT_STACK.sans).toContain("PingFang SC");
    expect(FONT_STACK.sans.endsWith("sans-serif")).toBe(true);
    expect(themes).toContain("--font-sans: -apple-system, BlinkMacSystemFont, \"Segoe UI\"");
  });
});
