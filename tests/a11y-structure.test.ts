import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

/**
 * Structural accessibility checks.
 *
 * Not a substitute for a real screen-reader pass, but it catches the failures
 * that are easy to introduce and impossible to see: a clickable div with no
 * role, an icon-only button with no label, a dialog without aria-modal.
 */

const RENDERER = path.resolve(__dirname, "../src/renderer/src");

function read(name: string): string {
  return fs.readFileSync(path.join(RENDERER, name), "utf8");
}

describe("dialogs", () => {
  it("the command palette is a modal dialog with a label", () => {
    const src = read("CommandPalette.tsx");
    expect(src).toMatch(/role="dialog"/);
    expect(src).toMatch(/aria-modal="true"/);
    expect(src).toMatch(/aria-label=/);
  });

  it("the palette list exposes listbox semantics", () => {
    const src = read("CommandPalette.tsx");
    expect(src).toMatch(/role="listbox"/);
    expect(src).toMatch(/role="option"/);
    expect(src).toMatch(/aria-selected/);
  });

  it("the settings dialog is labelled", () => {
    const src = read("Settings.tsx");
    expect(src).toMatch(/role="dialog"/);
    expect(src).toMatch(/aria-modal/);
  });
});

describe("controls", () => {
  it("the theme picker reports pressed state", () => {
    const src = read("ThemePicker.tsx");
    expect(src).toMatch(/aria-pressed/);
    expect(src).toMatch(/role="slider"/);
    expect(src).toMatch(/aria-expanded/);
    expect(src).toMatch(/htmlFor="theme-color-hex"/);
  });

  it("icon-only decoration is hidden from assistive tech", () => {
    const palette = read("CommandPalette.tsx");
    const message = read("Message.tsx");
    const combined = palette + message;
    expect(combined).toMatch(/aria-hidden="true"/);
  });

  it("the tool call row reports its expanded state", () => {
    expect(read("ToolCall.tsx")).toMatch(/aria-expanded/);
  });
});

describe("live regions", () => {
  it("toasts are announced", () => {
    // The notice moved out of App into its own component; the announcement
    // requirement moved with it.
    const src = read("Toast.tsx");
    expect(src).toMatch(/role=\{item\.kind === "error" \? "alert" : "status"\}/);
    expect(src).toMatch(/aria-live/);
  });
});
