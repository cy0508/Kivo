import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { loadSettings, saveSettings, defaultSettings, channelConfig } from "../src/core/settings";
import { resolveChannel, channelCredentialKey, type Channel } from "../src/core/models";

/**
 * Per-agent channels.
 *
 * The requirement was "each agent can be pointed at a different channel's model".
 * The shape that satisfies it, borrowed from cc-haha: a channel list with one active
 * entry, plus a per-agent override map. An agent with no override follows the active
 * channel, so a user with one key configures one channel and all six agents work.
 */

let tmp: string;
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "unix-agentch-"));
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

function ch(id: string, model: string): Channel {
  return {
    id,
    presetId: "custom",
    name: id.toUpperCase(),
    baseUrl: `https://${id}.example.com/v1`,
    apiFormat: "openai_chat",
    auth: "bearer",
    credentialKey: channelCredentialKey(id),
    model,
  };
}

describe("per-agent channels", () => {
  it("an override sends one agent to its own channel", () => {
    // This is the whole requirement: the file-tidying agent can run on a cheap
    // local model while the writing agents run on a hosted one.
    const s = defaultSettings();
    s.channels = [ch("a", "hosted-model"), ch("b", "local-model")];
    s.activeChannelId = "a";
    s.agentChannels = { files: "b" };
    const config = channelConfig(s);
    expect(resolveChannel(config, s.agentChannels.files)?.model).toBe("local-model");
    // And an agent with no override still lands on the active channel.
    expect(resolveChannel(config, s.agentChannels.humanize)?.model).toBe("hosted-model");
  });

  it("survives a round-trip through the settings file", () => {
    const file = path.join(tmp, "s.json");
    const s = defaultSettings();
    s.channels = [ch("a", "m1"), ch("b", "m2")];
    s.activeChannelId = "a";
    s.agentChannels = { files: "b", figure: "a" };
    saveSettings(file, s);
    const back = loadSettings(file);
    expect(back.agentChannels).toEqual({ files: "b", figure: "a" });
  });

  it("drops a pin that points at a channel the user deleted", () => {
    // Keeping it would strand that one agent with no model while the rest work,
    // and the cause would be invisible.
    const file = path.join(tmp, "s.json");
    fs.writeFileSync(
      file,
      JSON.stringify({
        channels: [{ id: "a", model: "m" }],
        activeChannelId: "a",
        agentChannels: { files: "gone", figure: "a" },
      }),
    );
    const loaded = loadSettings(file);
    expect(loaded.agentChannels.files).toBeUndefined();
    expect(loaded.agentChannels.figure).toBe("a");
  });

  it("ignores a non-string pin instead of resolving to something arbitrary", () => {
    const file = path.join(tmp, "s.json");
    fs.writeFileSync(
      file,
      JSON.stringify({ channels: [{ id: "a" }], agentChannels: { files: 42 } }),
    );
    expect(loadSettings(file).agentChannels).toEqual({});
  });

  it("does not resolve a remote plain-http channel", () => {
    const s = defaultSettings();
    s.channels = [{ ...ch("remote", "m"), baseUrl: "http://remote.example.com/v1" }];
    s.activeChannelId = "remote";
    expect(resolveChannel(channelConfig(s), null)).toBeNull();
  });
});

describe("image generation", () => {
  it("is off unless the channel explicitly enables it", () => {
    // Deciding by "the model field is filled" would make it impossible to turn
    // off without deleting text, and one accidental paste would enable drawing.
    const file = path.join(tmp, "i.json");
    fs.writeFileSync(
      file,
      JSON.stringify({
        channels: [
          { id: "a", model: "m", image: { model: "dall-e-3" } },
          { id: "b", model: "m", image: { enabled: false, model: "dall-e-3" } },
          { id: "c", model: "m", image: { enabled: true, model: "dall-e-3" } },
        ],
      }),
    );
    const loaded = loadSettings(file);
    expect(loaded.channels[0]?.image).toBeUndefined();
    expect(loaded.channels[1]?.image).toBeUndefined();
    expect(loaded.channels[2]?.image?.model).toBe("dall-e-3");
  });

  it("keeps an optional base url and protocol override", () => {
    const file = path.join(tmp, "i2.json");
    fs.writeFileSync(
      file,
      JSON.stringify({
        channels: [
          {
            id: "a",
            model: "m",
            image: {
              enabled: true,
              model: "flux",
              protocol: "gemini_native",
              baseUrl: "https://img.example.com/v1",
            },
          },
        ],
      }),
    );
    const img = loadSettings(file).channels[0]?.image!;
    expect(img.protocol).toBe("gemini_native");
    expect(img.baseUrl).toBe("https://img.example.com/v1");
  });
});

describe("model list cache", () => {
  it("survives a round-trip so the form can suggest names offline", () => {
    // A model name typed from memory is the most common reason a working key
    // looks broken; the cached list is what removes that class of mistake.
    const file = path.join(tmp, "k.json");
    fs.writeFileSync(
      file,
      JSON.stringify({
        channels: [{ id: "a", model: "m", knownModels: ["m", "other"] }],
      }),
    );
    expect(loadSettings(file).channels[0]?.knownModels).toEqual(["m", "other"]);
  });
});
