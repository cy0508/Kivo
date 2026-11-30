import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ThinkingBlock from "../src/renderer/src/ThinkingBlock";

const renderer = path.resolve(__dirname, "../src/renderer/src");
const read = (name: string) => fs.readFileSync(path.join(renderer, name), "utf8");

describe("assistant thinking state", () => {
  const thinking = read("ThinkingBlock.tsx");
  const message = read("Message.tsx");
  const app = read("App.tsx");
  const styles = read("layout.css");

  it("renders actual provider reasoning content instead of fabricated thought text", () => {
    expect(thinking).not.toContain('role="status"');
    expect(thinking).toContain('aria-expanded={expanded}');
    expect(thinking).toContain('aria-controls={contentId}');
    expect(thinking).toContain("content: string");
    expect(thinking).toContain("推理过程");
    expect(thinking).not.toContain("正在组织回答");
    expect(thinking).not.toContain("thinking-block-progress");
    const markup = renderToStaticMarkup(createElement(ThinkingBlock, {
      content: "先核对输入条件，再整理答案。",
      active: false,
    }));
    expect(markup).toContain("先核对输入条件，再整理答案。");
    expect(markup).toContain('aria-expanded="false"');
    expect(markup).toContain('hidden=""');
  });

  it("uses theme tokens and respects reduced-motion preferences", () => {
    expect(styles).toContain("--thinking-block-surface: color-mix(in srgb, var(--ds-accent) 5%, transparent)");
    expect(styles).toContain("var(--ds-accent)");
    expect(styles).toContain("@media (prefers-reduced-motion: reduce)");
    expect(styles).toContain(".thinking-block-content");
    expect(styles).toContain(".thinking-block-toggle");
    expect(styles).not.toContain(".thinking-block-progress > span");
  });

  it("keeps real reasoning visible alongside the streaming or completed answer", () => {
    expect(message).toContain('import ThinkingBlock from "./ThinkingBlock"');
    expect(message).toContain("message.thinking");
    expect(message).toContain("<ThinkingBlock content=");
  });

  it("shows an explicit zero cache read instead of calling it unreported", () => {
    expect(message).toContain("缓存读取 {message.usage.cacheRead.toLocaleString()}");
    expect(message).not.toContain("缓存读取未报告");
  });

  it("removes an empty response placeholder if a request ends without text", () => {
    expect(app).toContain('{ role: "assistant", text: "" }');
    expect(app).toContain('last?.role === "assistant" && !last.text.trim()');
  });
});
