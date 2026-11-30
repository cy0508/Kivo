import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { DEFAULT_CONTEXT_WINDOW, buildContextSnapshot, contextWindowOptions, estimateTokens, parseContextWindowInput, windowForModel } from "../src/core/contextUsage";
import { isContextWindow } from "../src/core/sessionTypes";

const root = path.resolve(__dirname, "..", "src", "renderer", "src");
const read = (name: string) => fs.readFileSync(path.join(root, name), "utf8");

describe("context usage", () => {
  it("counts each part of the window separately", () => {
    // The breakdown is the diagnostic view: "why is my context full" is answered by
    // knowing whether it is the system prompt, the history, or a pasted draft.
    const snap = buildContextSnapshot({
      model: "deepseek-chat",
      systemPrompt: "a".repeat(220),
      messages: [
        { role: "user", text: "b".repeat(110) },
        { role: "assistant", text: "c".repeat(110) },
        { role: "tool", text: "d".repeat(110) },
      ],
      draft: "e".repeat(22),
    });
    const byName = Object.fromEntries(snap.categories.map((c) => [c.name, c.tokens]));
    expect(byName["系统提示"]).toBe(100);
    expect(byName["你的提问"]).toBe(50);
    expect(byName["模型回复"]).toBe(50);
    expect(byName["工具结果"]).toBe(50);
    expect(byName["当前草稿"]).toBe(10);
    expect(snap.usedTokens).toBe(260);
  });

  it("never reports a fraction above 100%", () => {
    // A bar that renders past its track is worse than a wrong number: it looks like
    // a layout bug rather than a limit being hit.
    const snap = buildContextSnapshot({
      model: "gpt-4",
      systemPrompt: "x".repeat(200_000),
      messages: [],
    });
    expect(snap.percentage).toBe(100);
  });

  it("uses the 500K default for an unknown model while preserving known model limits", () => {
    expect(DEFAULT_CONTEXT_WINDOW).toBe(500_000);
    expect(windowForModel("some-unknown-model")).toBe(500_000);
    expect(windowForModel("claude-sonnet-4")).toBe(200_000);
    expect(windowForModel("qwen-plus")).toBe(500_000);
    expect(windowForModel("qwen2.5:7b")).toBe(32_768);
  });

  it("lets the channel override the table", () => {
    // A gateway can serve a model with a different window than its name suggests.
    expect(windowForModel("deepseek-chat", 1_000_000)).toBe(1_000_000);
  });

  it("offers model-aware context choices and keeps an explicit selection", () => {
    expect(contextWindowOptions("gpt-6.1-sol")).toEqual([8_192, 16_384, 32_768, 65_536, 128_000]);
    expect(contextWindowOptions("unknown")).toContain(500_000);
    expect(contextWindowOptions("qwen-plus")).toContain(500_000);
    expect(contextWindowOptions("unknown", 128_000)).toContain(128_000);
    expect(buildContextSnapshot({ model: "m", systemPrompt: "hi", messages: [], declaredWindow: 65_536 }).maxTokens).toBe(65_536);
  });

  it("accepts custom context windows up to 1M and rejects invalid bounds", () => {
    expect(parseContextWindowInput("96K")).toBe(96_000);
    expect(parseContextWindowInput("500000")).toBe(500_000);
    expect(parseContextWindowInput("1M")).toBe(1_000_000);
    expect(parseContextWindowInput("1000001")).toBeNull();
    expect(isContextWindow(96_000)).toBe(true);
    expect(isContextWindow(999_999)).toBe(true);
    expect(isContextWindow(1_000_000)).toBe(true);
    expect(isContextWindow(1_000_001)).toBe(false);
    expect(isContextWindow(512)).toBe(false);
    expect(contextWindowOptions("gpt-6.1-sol", 96_000)).toContain(96_000);
  });

  it("marks the number as an estimate", () => {
    // Presenting a character-count estimate as exact is the one failure mode a user
    // cannot detect until it bites them at the boundary.
    const snap = buildContextSnapshot({ model: "m", systemPrompt: "hi", messages: [] });
    expect(snap.estimated).toBe(true);
    expect(read("ContextMeter.tsx")).toContain("估算");
  });

  it("does not count whitespace as content", () => {
    expect(estimateTokens("   \n\n   ")).toBe(0);
    expect(estimateTokens("")).toBe(0);
  });
});

describe("composer controls", () => {
  it("picks a channel without leaving the composer", () => {
    // A chip that opens settings is a link, not a picker: choosing a model
    // mid-conversation has to affect the next message.
    const picker = read("ChannelPicker.tsx");
    expect(picker).toContain("onPick");
    expect(picker).toContain("管理渠道");
    expect(picker).toMatch(/role="listbox"/);
  });

  it("opens upward because the composer sits at the bottom", () => {
    const css = fs.readFileSync(
      path.resolve(__dirname, "..", "src", "renderer", "src", "layout.css"),
      "utf8",
    );
    expect(css).toMatch(/\.chan-menu \{[\s\S]*?bottom: calc\(100% \+ 6px\)/);
    expect(css).toMatch(/\.ctx-panel \{[\s\S]*?bottom: calc\(100% \+ 6px\)/);
  });

  it("sits the picker on the right, beside the context ring", () => {
    // cc-haha's composer order: context ring, model, send. The picker used to sit
    // beside the paperclip on the left, which made it look like an attachment control
    // instead of a request setting.
    const composer = read("Composer.tsx");
    const order = [
      composer.indexOf("<ContextMeter"),
      composer.indexOf("<ChannelPicker"),
      composer.indexOf("composer-send"),
    ];
    expect(order.every((n) => n > 0)).toBe(true);
    expect(order[0]).toBeLessThan(order[1]!);
    expect(order[1]!).toBeLessThan(order[2]!);
    // And it is gone from the left group.
    // A greedy match would cross the whole file; look only inside the left group.
    const left = composer.slice(composer.indexOf('composer-left'), composer.indexOf('composer-spacer'));
    expect(left).not.toContain('ChannelPicker');
  });

  it("wires both controls into the composer", () => {
    const composer = read("Composer.tsx");
    const picker = read("ChannelPicker.tsx");
    expect(composer).toContain("<ChannelPicker");
    expect(composer).toContain("<ContextMeter");
    expect(composer).toContain("onPickReasoningLevel={onPickReasoningLevel}");
    expect(composer).not.toContain("<ReasoningPicker");
    expect(picker).toContain('role="dialog"');
    expect(picker).toContain("model-effort-option");
  });

  it("keeps the context length out of the composer menu", () => {
    // Context length is a project-level default set in 设置 → 模型. A grid of
    // window sizes on the home screen turned a chat composer into a settings
    // page, and the user asked for it to be gone.
    const composer = read("Composer.tsx");
    const picker = read("ChannelPicker.tsx");
    const app = read("App.tsx");
    expect(picker).not.toContain("model-context-option");
    expect(picker).not.toContain("onPickContextWindow");
    expect(picker).not.toContain("上下文长度");
    expect(composer).not.toContain("contextWindowOptions");
    expect(composer).not.toContain("onPickContextWindow");
    expect(app).not.toContain("composerContextOptions");
  });

  it("still lets the composer menu search a long channel list", () => {
    const picker = read("ChannelPicker.tsx");
    expect(picker).toContain('placeholder="搜索模型"');
    expect(picker).toContain("filtered");
    expect(picker).toContain("role=\"option\"");
  });

  it("shows actionable feedback while attachments are prepared", () => {
    const composer = read("Composer.tsx");
    const uploadLimits = fs.readFileSync(path.resolve(__dirname, "..", "src", "core", "attachmentLimits.ts"), "utf8");
    expect(composer).toContain("validateUploadBatch");
    expect(composer).toContain("onPasteCapture={handlePaste}");
    expect(composer).toContain('role="status" aria-live="polite"');
    expect(composer).toContain('role="alert"');
    expect(uploadLimits).toContain("MAX_ATTACHMENT_TOTAL_BYTES");
  });
});
