import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  loadSettings,
  saveSettings,
  defaultSettings,
  channelConfig,
  readChannels,
} from "../src/core/settings";
import { resolveChannel, channelCredentialKey, type Channel } from "../src/core/models";

let tmp: string;
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "unix-settings-"));
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

function ch(over: Partial<Channel> = {}): Channel {
  return {
    id: "a",
    presetId: "custom",
    name: "A",
    baseUrl: "https://api.example.com/v1",
    apiFormat: "openai_chat",
    auth: "bearer",
    credentialKey: channelCredentialKey("a"),
    model: "m",
    ...over,
  };
}

describe("settings", () => {
  it("round-trips channels and workspace", () => {
    const file = path.join(tmp, "s.json");
    const s = defaultSettings();
    s.channels = [ch({ model: "gpt-4o", name: "主账号" })];
    s.activeChannelId = "a";
    s.lastWorkspace = "D:/work";
    saveSettings(file, s);

    const back = loadSettings(file);
    expect(back.channels).toHaveLength(1);
    expect(back.channels[0]?.model).toBe("gpt-4o");
    expect(back.channels[0]?.name).toBe("主账号");
    expect(back.activeChannelId).toBe("a");
    expect(back.lastWorkspace).toBe("D:/work");
  });

  it("preserves the order the user arranged", () => {
    // Order is the user's, not sorted on load: a list that reshuffles itself on
    // restart loses the meaning of "the one at the top".
    const file = path.join(tmp, "o.json");
    const s = defaultSettings();
    s.channels = [ch({ id: "z", name: "Z" }), ch({ id: "a", name: "A" })];
    saveSettings(file, s);
    expect(loadSettings(file).channels.map((c) => c.id)).toEqual(["z", "a"]);
  });

  it("returns defaults for a missing file", () => {
    const s = loadSettings(path.join(tmp, "nope.json"));
    expect(s.channels).toEqual([]);
    expect(s.activeChannelId).toBeNull();
  });

  it("uses 500K as the default context window and persists a changed default", () => {
    const file = path.join(tmp, "context.json");
    const s = defaultSettings();
    expect(s.defaultContextWindow).toBe(500_000);

    s.defaultContextWindow = 200_000;
    saveSettings(file, s);

    expect(loadSettings(file).defaultContextWindow).toBe(200_000);
  });

  it("falls back to 500K for an invalid saved default context window", () => {
    const file = path.join(tmp, "invalid-context.json");
    fs.writeFileSync(file, JSON.stringify({ defaultContextWindow: 1_000_001 }));

    expect(loadSettings(file).defaultContextWindow).toBe(500_000);
  });

  it("returns defaults for corrupt json instead of throwing", () => {
    const file = path.join(tmp, "bad.json");
    fs.writeFileSync(file, "{not json");
    expect(loadSettings(file).channels).toEqual([]);
  });

  it("ignores an unknown top-level field without dropping known ones", () => {
    const file = path.join(tmp, "t.json");
    fs.writeFileSync(file, JSON.stringify({ theme: "purple", lastWorkspace: "D:/w" }));
    const loaded = loadSettings(file);
    // The theme is not a settings field (it lives in localStorage so it can be
    // applied before first paint); an unknown key must not break the rest.
    expect(loaded.lastWorkspace).toBe("D:/w");
  });

  it("drops an active id that points at a deleted channel", () => {
    // Keeping it would make resolveChannel return null everywhere and look like a
    // bug rather than a deleted channel.
    const file = path.join(tmp, "d.json");
    fs.writeFileSync(
      file,
      JSON.stringify({ channels: [ch({ id: "a" })], activeChannelId: "gone" }),
    );
    expect(loadSettings(file).activeChannelId).toBeNull();
  });
});

describe("channelConfig", () => {
  it("is empty for an unconfigured install", () => {
    expect(channelConfig(defaultSettings())).toEqual({ channels: [], activeId: null });
  });

  it("carries the channels through to the resolver", () => {
    const s = defaultSettings();
    s.channels = [ch({ model: "my-model" })];
    s.activeChannelId = "a";
    const resolved = resolveChannel(channelConfig(s), null)!;
    expect(resolved.model).toBe("my-model");
    expect(resolved.baseUrl).toContain("example.com");
  });
});

describe("readChannels", () => {
  it("drops an entry with no id rather than inventing one", () => {
    // An invented id would not match the credential key stored against the real
    // one, so the channel would silently fail to authenticate.
    expect(readChannels([{ name: "x" }, { id: "ok", name: "y" }])).toHaveLength(1);
    expect(readChannels([{ name: "x" }])).toEqual([]);
  });

  it("fills a missing preset id with custom", () => {
    const [c] = readChannels([{ id: "a" }]);
    expect(c?.presetId).toBe("custom");
  });

  it("preserves a valid Pi provider id and drops a malformed Pi channel", () => {
    const channels = readChannels([
      { id: "pi-openai", presetId: "pi_builtin", piProviderId: "openai", model: "gpt-4o" },
      { id: "pi-invalid", presetId: "pi_builtin", piProviderId: "../credentials" },
    ]);
    expect(channels).toHaveLength(1);
    expect(channels[0]?.piProviderId).toBe("openai");
  });

  it("normalises a trailing slash in the base URL", () => {
    // A double slash once a caller appends "/chat/completions" is a confusing 404.
    const [c] = readChannels([{ id: "a", baseUrl: "https://x.example/v1/" }]);
    expect(c?.baseUrl).toBe("https://x.example/v1");
  });

  it("keeps an invalid base URL instead of blanking it", () => {
    // Rejecting it here would make the whole settings file unloadable; the panel
    // is where the user can see and fix it.
    const [c] = readChannels([{ id: "a", baseUrl: "not a url" }]);
    expect(c?.baseUrl).toBe("not a url");
  });

  it("falls back to a sane protocol and auth strategy", () => {
    const [c] = readChannels([{ id: "a", apiFormat: "nonsense", auth: "nonsense" }]);
    expect(c?.apiFormat).toBe("openai_chat");
    expect(c?.auth).toBe("bearer");
  });

  it("returns an empty list for a non-array", () => {
    expect(readChannels("nope")).toEqual([]);
    expect(readChannels(undefined)).toEqual([]);
  });
});
