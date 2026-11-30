import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

/**
 * The settings dialog has to look like one application.
 *
 * Four sections are list/detail (models, sessions) or grouped rows
 * (general, appearance). The failure this guards against is one section quietly
 * keeping an older layout, so the dialog reads as two products stitched together -
 * which is exactly what happened while the sections were being ported one at a time.
 */

const read = (name: string) =>
  fs.readFileSync(path.resolve(__dirname, "../src/renderer/src", name), "utf8");

const settings = read("Settings.tsx");
const sessions = read("SessionConfig.tsx");
const general = read("GeneralSettings.tsx");
const models = read("ModelsConfig.tsx");
const appearance = read("AppearanceSettings.tsx");

describe("every section is reachable", () => {
  it("the tab strip lists the four sections", () => {
    for (const label of ["通用", "模型", "外观", "会话"]) {
      expect(settings, label).toContain(`label: "${label}"`);
    }
  });

  it("the agent and skill pages are gone, not merely unlinked", () => {
    // They were removed on request: the roster and the skill set are fixed at build
    // time, so a page that only displays them is a page with nothing to do. A
    // half-removal that leaves the tab in the strip would be worse than keeping it.
    expect(settings).not.toMatch(/id: "agents"/);
    expect(settings).not.toMatch(/id: "skills"/);
    expect(settings).not.toContain("AgentsConfig");
    expect(settings).not.toContain("SkillsConfig");
  });
});

describe("layout consistency", () => {
  it("the session section uses the shared split view", () => {
    expect(sessions).toMatch(/ConfigSplitView/);
  });

  it("the model section is a card list, and every card has test and edit", () => {
    // Following cc-haha: channels are independent things, so reading them all at
    // once is the common case and drilling into one is the rare one.
    expect(models).toContain("mdl-card");
    expect(models).toMatch(/>\s*测试\s*</);
    expect(models).toMatch(/>\s*编辑\s*</);
  });

  it("the row sections use the shared row classes", () => {
    // General uses PI-Web's label-left / control-right rows; Appearance uses the
    // range rows. Neither invents a third shape.
    expect(general).toMatch(/settings-chat-option/);
    expect(appearance).toMatch(/settings-range-row/);
  });

  it("no section still uses the old stacked group layout", () => {
    // settings-group was the pre-port shape; one section keeping it is how the
    // dialog starts looking like two products.
    for (const [name, src] of Object.entries({ sessions, general, models })) {
      expect(src, name).not.toContain("settings-group-heading");
    }
  });
});

describe("sessions", () => {
  it("offers archived and recycle-bin views", () => {
    expect(sessions).toContain('value={view}');
    expect(sessions).toContain('value: "archived"');
    expect(sessions).toContain('value: "deleted"');
  });

  it("offers restore actions for both session states", () => {
    expect(sessions).toContain("restoreArchivedSession");
    expect(sessions).toContain("restoreDeletedSession");
  });

  it("explains the three-day recycle-bin retention", () => {
    expect(sessions).toContain("三天后自动清理");
  });
});
