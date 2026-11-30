import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { isComposerEditorTarget, shouldSendOnEnter } from "../src/renderer/src/useEnterSendMode";

/**
 * Enter-to-send.
 *
 * This started as a lie: the send button's tooltip said "发送 (Enter)" and no
 * code listened for Enter at all. These assertions exist so the promise and the
 * behaviour stay together.
 *
 * The IME case is the one that matters most here. While a Chinese candidate
 * window is open, Enter confirms the candidate; sending on that keypress submits
 * half a word and drops the rest, which is the single bug that makes a
 * Chinese-first app feel broken.
 */

const key = (over: Partial<{
  key: string;
  shiftKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  isComposing: boolean;
  keyCode: number;
  defaultPrevented: boolean;
}> = {}) => ({
  key: "Enter",
  shiftKey: false,
  ...over,
});

describe("Enter sends", () => {
  it("sends on a plain Enter", () => {
    expect(shouldSendOnEnter(key())).toBe(true);
  });

  it("does not send on Shift+Enter", () => {
    expect(shouldSendOnEnter(key({ shiftKey: true }))).toBe(false);
  });
  it("sends on Enter with other modifiers", () => {
    expect(shouldSendOnEnter(key({ ctrlKey: true }))).toBe(true);
    expect(shouldSendOnEnter(key({ metaKey: true }))).toBe(true);
  });

  it("does not send when the editor has already handled Enter", () => {
    expect(shouldSendOnEnter(key({ defaultPrevented: true }))).toBe(false);
  });
});

describe("composer editor target", () => {
  it("recognizes the mentions editor regardless of its contenteditable mode", () => {
    const selectors: string[] = [];
    const editorTarget = {
      closest(selector: string) {
        selectors.push(selector);
        return selector === "[data-mentions-editor]" ? {} : null;
      },
    };

    expect(isComposerEditorTarget(editorTarget)).toBe(true);
    expect(selectors).toEqual(["[data-mentions-editor]"]);
  });

  it("ignores key events from controls outside the editor", () => {
    expect(isComposerEditorTarget({ closest: () => null })).toBe(false);
  });
});

describe("composition", () => {
  it("never sends while an IME is composing", () => {
    // Enter here confirms the candidate, not the message.
    expect(shouldSendOnEnter(key({ isComposing: true }))).toBe(false);
    expect(shouldSendOnEnter(key({ isComposing: false, keyCode: 229 }))).toBe(false);
  });

  it("sends once composition has ended", () => {
    expect(shouldSendOnEnter(key({ isComposing: false }))).toBe(true);
  });
});

describe("other keys", () => {
  it("ignores every key that is not Enter", () => {
    for (const k of ["a", "Tab", "Escape", "Backspace", "ArrowUp"]) {
      expect(shouldSendOnEnter(key({ key: k })), k).toBe(false);
    }
  });
});

describe("wiring", () => {
  const composer = fs.readFileSync(
    path.resolve(__dirname, "../src/renderer/src/Composer.tsx"),
    "utf8",
  );
  it("the composer actually listens for Enter", () => {
    expect(composer).toMatch(/shouldSendOnEnter\(event\.nativeEvent\)/);
    expect(composer).toMatch(/isComposerEditorTarget\(event\.target\)/);
  });

  it("clears the editor when the draft is emptied from outside", () => {
    // The editor keeps its own DOM state: sending set value to "" but the
    // contenteditable kept rendering the sent text, so the next keystroke
    // appended to text the user thought was gone.
    expect(composer).toMatch(/handle\.clear\(\)/);
  });
});
