import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

/**
 * No stock menu bar in the desktop shell.
 *
 * Electron installs a default File/Edit/View/Window menu, and on Windows it is
 * drawn *inside* the window, directly above the app. That strip is not part of
 * the product: every action in it is either meaningless here (Reload, Toggle
 * DevTools) or reachable from the UI's own controls, and it pushes the whole
 * layout down by a row that the design never accounted for.
 *
 * Removing it is a one-line call, which makes it easy to lose in a refactor, so
 * the behaviour is pinned here. macOS is exempt because the application menu is
 * owned by the system and carries Cmd+Q / Cmd+C.
 */

const main = fs.readFileSync(path.resolve(__dirname, "../src/main/index.ts"), "utf8");

describe("desktop window chrome", () => {
  it("removes the default application menu outside macOS", () => {
    expect(main).toMatch(/if \(process\.platform !== "darwin"\) Menu\.setApplicationMenu\(null\)/);
  });

  it("removes it before the first window is created", () => {
    const menuAt = main.indexOf("Menu.setApplicationMenu(null)");
    const windowAt = main.indexOf("createWindow();");
    expect(menuAt).toBeGreaterThan(-1);
    expect(windowAt).toBeGreaterThan(-1);
    expect(menuAt).toBeLessThan(windowAt);
  });
});
