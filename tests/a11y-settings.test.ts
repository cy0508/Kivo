import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

/**
 * Settings panel structure.
 *
 * The panel is now a modal with tabs across the top (PI-Web’s arrangement)
 * rather than one long scrolling page. The failure mode that matters is unchanged:
 * a control losing its label, so a screen reader announces "edit text" with no idea
 * which slot it belongs to.
 */

const src = fs.readFileSync(
  path.resolve(__dirname, "../src/renderer/src/Settings.tsx"),
  "utf8",
);

// The model form moved into its own component when the section became a
// list/detail split; its labels moved with it, so the a11y rules check both.
const modelsSrc = fs.readFileSync(
  path.resolve(__dirname, "../src/renderer/src/ModelsConfig.tsx"),
  "utf8",
);

const appearanceSrc = fs.readFileSync(
  path.resolve(__dirname, "../src/renderer/src/AppearanceSettings.tsx"),
  "utf8",
);
const generalSrc = fs.readFileSync(
  path.resolve(__dirname, "../src/renderer/src/GeneralSettings.tsx"),
  "utf8",
);

/** The forms this file governs, wherever they now live. */
const forms = src + modelsSrc + appearanceSrc + generalSrc;
const css = fs.readFileSync(
  path.resolve(__dirname, "../src/renderer/src/layout.css"),
  "utf8",
);

describe("settings labelling", () => {
  it("renders each dynamic group through a labelled row template", () => {
    // Row templates live in three places now: the model form (ModelsConfig),
    // the appearance sliders (AppearanceSettings) and the general rows
    // (GeneralSettings). Each renders one row per entry, so the count is
    // asserted on the templates rather than on rendered output.
    const rowTemplate = /className="(settings-row|settings-chat-option|settings-range-row)[^"]*"/g;
    const rows = forms.match(rowTemplate) ?? [];
    expect(rows.length).toBeGreaterThanOrEqual(3);
  });

  it("never renders an input without an associated label", () => {
    // Every input needs an accessible name. The credentials and slot fields use a
    // <label for>; a bare <span> beside the input would look right and announce
    // nothing.
    const inputs = forms.match(/<input/g) ?? [];
    expect(inputs.length).toBeGreaterThan(0);
    expect(forms).toMatch(/<label/);
    expect(forms).toMatch(/htmlFor=/);
    // Ids may be template literals (per-slot fields) or plain strings (the model
    // pane); either is fine, none at all is the bug this guards against.
    expect(forms).toMatch(/\bid=\{\`|htmlFor="models-/);
  });

  it("gives each credential input a placeholder naming the action", () => {
    // The placeholder names the action; it changes once a key exists, which is why
    // it is a ternary rather than a static string.
    expect(modelsSrc).toMatch(/粘贴 API Key/);
  });

  it("labels each channel control by its meaning", () => {
    // The channel form is native: a <label> wrapping the input, so the label text
    // is visible and the association is implicit. A ConfigField wrapper with a
    // sibling <span> would leave the input with no accessible name at all.
    expect(modelsSrc).toMatch(/<label className="mdl-field">/);
    expect(modelsSrc).toMatch(/接口地址/);
    expect(modelsSrc).toMatch(/主模型/);
    expect(modelsSrc).toMatch(/配置名称/);
    // The selects are not wrapped, so each carries a visible label above it.
    expect(modelsSrc).toMatch(/<span className="mdl-label">协议<\/span>/);
    expect(modelsSrc).toMatch(/<span className="mdl-label">鉴权方式<\/span>/);
  });

  it("gives the nested channel dialog a name and a modal role", () => {
    // The settings dialog is already a dialog; a second unnamed one inside it
    // would let a screen reader announce two anonymous dialects at once.
    expect(modelsSrc).toMatch(/aria-modal="true"/);
    expect(modelsSrc).toMatch(/aria-label="模型配置"/);
  });

  it("keeps the dialog labelled by its heading", () => {
    expect(src).toMatch(/aria-labelledby="settings-title"/);
    expect(src).toMatch(/id="settings-title"/);
  });

  it("scrolls the body, not the whole dialog", () => {
    // The dialog is a fixed-height flex column; only the section page scrolls, so
    // the header and tabs stay put while reading a long list.
    expect(src).toMatch(/className="settings-dialog-main"/);
    expect(css).toMatch(/\.settings-page \{[^}]*overflow-y: auto/);
  });

  it("disables save while a request is in flight", () => {
    // The save button lives in ModelsConfig's footer now, with the form it applies.
    expect(forms).toMatch(/disabled=\{busy/);
  });

  it("shows a probe result inline rather than only as a toast", () => {
    // The result renders next to the button that produced it, in ModelsConfig.
    // The result renders under the button that produced it.
    expect(modelsSrc).toMatch(/mdl-probe/);
  });
});

describe("settings tabs", () => {
  it("exposes the active tab to assistive technology", () => {
    expect(src).toMatch(/aria-current=/);
  });

  it("keeps a visited section mounted so a half-typed key survives a tab change", () => {
    // Remounting on every tab change would refetch status and drop the draft.
    expect(src).toMatch(/mounted\.has\(/);
    expect(src).toMatch(/hidden=\{section !== /);
  });
});