import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { loadSettings, saveSettings, defaultSettings, readChannels } from "../src/core/settings";

/**
 * Settings validation.
 *
 * settings.json is the one file a user can hand-edit, and it feeds directly into
 * the model configuration. A wrong value there should degrade to a default, not
 * produce a channel that silently never answers.
 */

let dir: string;
let file: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "unix-set-"));
  file = path.join(dir, "settings.json");
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("loading", () => {
  it("falls back to defaults for a corrupt file", () => {
    fs.writeFileSync(file, "{not json");
    expect(loadSettings(file).channels).toEqual([]);
  });

  it("falls back for a non-object root", () => {
    fs.writeFileSync(file, "[1,2,3]");
    expect(loadSettings(file).channels).toEqual([]);
  });

  it("ignores a channels value that is not an array", () => {
    fs.writeFileSync(file, JSON.stringify({ channels: "nope" }));
    expect(loadSettings(file).channels).toEqual([]);
  });

  it("keeps a valid channel", () => {
    fs.writeFileSync(
      file,
      JSON.stringify({ channels: [{ id: "a", model: "gpt-4o" }] }),
    );
    expect(loadSettings(file).channels[0]?.model).toBe("gpt-4o");
  });

  it("keeps an insecure channel editable but marks it unusable", () => {
    const [channel] = readChannels([{ id: "remote", baseUrl: "http://api.example.com/v1" }]);
    expect(channel?.unusableReason).toContain("必须用 https");
  });

  it("falls back from an invalid credential key to the channel slot", () => {
    const [channel] = readChannels([{ id: "a", credentialKey: "Not A Key" }]);
    expect(channel?.credentialKey).toBe("channel:a");
    const [uppercase] = readChannels([{ id: "A", credentialKey: "Not A Key" }]);
    expect(uppercase?.credentialKey).toBe("channel:a");
  });

  it("drops one broken channel without losing the others", () => {
    // A single bad entry must not cost the user their whole configuration.
    const [c] = readChannels([{ name: "broken" }, { id: "ok", model: "m" }]);
    expect(c?.id).toBe("ok");
  });
});

describe("saving", () => {
  it("round-trips", () => {
    const settings = defaultSettings();
    settings.channels = [
      {
        id: "a",
        presetId: "custom",
        name: "A",
        baseUrl: "https://x.example/v1",
        apiFormat: "openai_chat",
        auth: "bearer",
        credentialKey: "channel:a",
        model: "m",
      },
    ];
    settings.activeChannelId = "a";
    settings.lastWorkspace = "D:/w";
    saveSettings(file, settings);
    const loaded = loadSettings(file);
    expect(loaded.channels[0]?.model).toBe("m");
    expect(loaded.activeChannelId).toBe("a");
    expect(loaded.lastWorkspace).toBe("D:/w");
  });

  it("creates the parent directory", () => {
    const nested = path.join(dir, "a", "b", "settings.json");
    saveSettings(nested, defaultSettings());
    expect(fs.existsSync(nested)).toBe(true);
  });
});

describe("secrets never reach settings.json", () => {
  it("stores a credential key name, not a value", () => {
    // A channel that carried its own key would leak it into any settings file the
    // user shares or pastes into an issue.
    const settings = defaultSettings();
    settings.channels = [
      {
        id: "a",
        presetId: "custom",
        name: "A",
        baseUrl: "https://x.example/v1",
        apiFormat: "openai_chat",
        auth: "bearer",
        credentialKey: "channel:a",
        model: "m",
      },
    ];
    saveSettings(file, settings);
    const raw = fs.readFileSync(file, "utf8");
    expect(raw).toContain("channel:a");
    expect(raw).not.toMatch(/sk-[A-Za-z0-9]/);
  });
});
