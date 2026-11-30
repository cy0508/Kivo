import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { loadSettings, saveSettings, defaultSettings } from "../src/core/settings";

/**
 * Settings recovery.
 *
 * A corrupt settings file must never make the app unusable — the user cannot fix
 * it without knowing where it lives. Every failure mode degrades to defaults.
 */

let tmp: string;
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "unix-rec-"));
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe("settings recovery", () => {
  it("recovers from a truncated json file", () => {
    const file = path.join(tmp, "s.json");
    fs.writeFileSync(file, '{"channels": [{"id":"a"');
    expect(loadSettings(file).channels).toEqual([]);
  });

  it("recovers from a json array", () => {
    const file = path.join(tmp, "s.json");
    fs.writeFileSync(file, "[1,2,3]");
    expect(loadSettings(file).channels).toEqual([]);
  });

  it("recovers from a json null", () => {
    const file = path.join(tmp, "s.json");
    fs.writeFileSync(file, "null");
    expect(loadSettings(file).channels).toEqual([]);
  });

  it("recovers from an empty file", () => {
    const file = path.join(tmp, "s.json");
    fs.writeFileSync(file, "");
    expect(loadSettings(file).channels).toEqual([]);
  });

  it("ignores a channels value that is not an array", () => {
    const file = path.join(tmp, "s.json");
    fs.writeFileSync(file, JSON.stringify({ channels: "nope" }));
    expect(loadSettings(file).channels).toEqual([]);
  });

  it("ignores a non-string lastWorkspace", () => {
    const file = path.join(tmp, "s.json");
    fs.writeFileSync(file, JSON.stringify({ lastWorkspace: 42 }));
    expect(loadSettings(file).lastWorkspace).toBeUndefined();
  });

  it("reads a file that starts with a BOM", () => {
    // An editor that writes a BOM - Windows PowerShell's UTF8 encoding is one -
    // makes JSON.parse throw, and the caller then falls back to defaults. That
    // silently discards every channel the user configured, with no message, which
    // looks exactly like the app forgetting them.
    const file = path.join(tmp, "bom.json");
    const body = JSON.stringify({ channels: [{ id: "a", model: "m" }], activeChannelId: "a" });
    fs.writeFileSync(file, "\uFEFF" + body, "utf8");
    const loaded = loadSettings(file);
    expect(loaded.channels).toHaveLength(1);
    expect(loaded.channels[0]?.model).toBe("m");
    expect(loaded.activeChannelId).toBe("a");
  });

  it("creates the parent directory on save", () => {
    const file = path.join(tmp, "deep", "nested", "s.json");
    saveSettings(file, defaultSettings());
    expect(fs.existsSync(file)).toBe(true);
  });

  it("round-trips after a recovery", () => {
    const file = path.join(tmp, "s.json");
    fs.writeFileSync(file, "broken");
    const recovered = loadSettings(file);
    recovered.channels = [{ id: "a", presetId: "custom", name: "A", baseUrl: "https://x/v1", apiFormat: "openai_chat", auth: "bearer", credentialKey: "channel:a", model: "m" }];
    saveSettings(file, recovered);
    expect(loadSettings(file).channels[0]?.model).toBe("m");
  });
});