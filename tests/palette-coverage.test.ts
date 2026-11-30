import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

/**
 * Global search coverage.
 *
 * Ctrl+K is the only way to reach something you cannot see. If it silently covers
 * just commands, a user with thirty sessions has no way to find the one they want
 * except scrolling — and the palette looks broken rather than incomplete.
 */

const ROOT = path.resolve(__dirname, "..");
const app = fs.readFileSync(path.join(ROOT, "src/renderer/src/App.tsx"), "utf8");
const settings = fs.readFileSync(path.join(ROOT, "src/renderer/src/Settings.tsx"), "utf8");

describe("palette coverage", () => {
  it("searches every session, not a truncated slice", () => {
    expect(app).toMatch(/for \(const session of sessions\)/);
    expect(app).not.toMatch(/sessions\.slice\(0, 8\)/);
  });

  it("indexes settings rows", () => {
    expect(app).toContain("SETTINGS_ROWS");
  });

  it("every settings row it advertises has a matching section", () => {
    // Scoped to the SETTINGS_ROWS block: the slash-command list uses the same
    // {id, label} shape and would otherwise be matched by mistake.
    const block = app.slice(
      app.indexOf("const SETTINGS_ROWS"),
      app.indexOf("] as const", app.indexOf("const SETTINGS_ROWS")),
    );
    const ids = [...block.matchAll(/\{ id: "([a-z-]+)", label: "/g)].map((m) => m[1]);
    expect(ids.length).toBeGreaterThan(3);
    // The ids must match the tab ids the panel actually renders, or a palette hit
    // switches to a section that does not exist and the dialog opens blank.
    for (const id of ids) {
      expect(settings, "settings missing tab " + id).toContain('"' + id + '"');
    }
  });

  it("a palette hit opens the matching section", () => {
    // The panel is tabbed now, so a hit switches tab rather than scrolling to a row.
    // Scrolling would land the user on a section that is not mounted.
    expect(app).toContain("initialSection={settingsAnchor}");
    expect(settings).toContain("initialSection");
  });

  it("opens on the requested section, and only as an initial value", () => {
    // Re-applying it on every render would fight the user switching tabs.
    expect(settings).toMatch(/useState<[^>]+>\(START\)/);
  });

  it("the anchor clears when the dialog closes", () => {
    expect(app).toContain("setSettingsAnchor(null)");
  });
});