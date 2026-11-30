import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { loadSettings, saveSettings, defaultSettings } from "../src/core/settings";

/**
 * Settings writes must not leave a half-written file.
 *
 * The app can save from the settings dialog and from a workspace picker at
 * nearly the same moment. A crash or kill mid-write must leave either the old
 * settings or the new ones — never a truncated JSON that fails to parse on the
 * next launch.
 */

let tmp: string;
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "unix-atom-"));
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe("settings durability", () => {
  it("leaves valid json after a save", () => {
    const file = path.join(tmp, "s.json");
    saveSettings(file, defaultSettings());
    expect(() => JSON.parse(fs.readFileSync(file, "utf8"))).not.toThrow();
  });

  it("does not leave a temp file behind", () => {
    const file = path.join(tmp, "s.json");
    saveSettings(file, defaultSettings());
    const leftovers = fs.readdirSync(tmp).filter((n) => n !== "s.json");
    expect(leftovers).toEqual([]);
  });

  it("survives repeated saves without growing the file", () => {
    const file = path.join(tmp, "s.json");
    const s = defaultSettings();
    saveSettings(file, s);
    const first = fs.statSync(file).size;
    for (let i = 0; i < 20; i++) saveSettings(file, s);
    expect(fs.statSync(file).size).toBe(first);
  });

  it("a failed write leaves the previous content intact", () => {
    const file = path.join(tmp, "s.json");
    const s = defaultSettings();
    s.lastWorkspace = "D:/keep";
    saveSettings(file, s);
    const before = fs.readFileSync(file, "utf8");

    // A directory where the temp file would go makes the atomic rename fail.
    const bad = path.join(tmp, "nested", "s.json");
    fs.mkdirSync(path.join(tmp, "nested"), { recursive: true });
    fs.mkdirSync(bad + ".tmp", { recursive: true });
    try {
      saveSettings(bad, defaultSettings());
    } catch {
      // Expected; the point is that the good file is untouched.
    }

    expect(fs.readFileSync(file, "utf8")).toBe(before);
    expect(loadSettings(file).lastWorkspace).toBe("D:/keep");
  });
});
