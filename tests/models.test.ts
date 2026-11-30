import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createCredentialStore } from "../src/core/credentials";
import {
  resolveChannel,
  visionModelOf,
  findChannel,
  getPreset,
  selectablePresets,
  newChannel,
  newPiChannel,
  normalizeImage,
  isApiFormat,
  isAuthStrategy,
  piApiForFormat,
  channelCredentialKey,
  emptyChannelConfig,
  PRESETS,
  type Channel,
  type ChannelConfig,
} from "../src/core/models";

let tmp: string;

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "unix-models-"));
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

/**
 * Channels, not slots.
 *
 * The old model had four fixed slots with a provider baked in, which could not
 * express "I have two DeepSeek keys" or "point this agent at my own gateway".
 * These assertions pin the shape that replaced it.
 */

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

describe("presets", () => {
  it("every preset is complete enough to create a channel from", () => {
    // A preset missing a protocol or an auth strategy produces a channel that
    // cannot authenticate, which reads as a bug in the app rather than the form.
    for (const p of PRESETS) {
      expect(isApiFormat(p.apiFormat), p.id).toBe(true);
      expect(isAuthStrategy(p.auth), p.id).toBe(true);
      expect(typeof p.defaultModel, p.id).toBe("string");
      expect(typeof p.needsApiKey, p.id).toBe("boolean");
    }
  });

  it("a local preset needs no API key", () => {
    // Asking a local-server user for a secret is the fastest way to convince them
    // this cannot work.
    expect(getPreset("ollama")?.needsApiKey).toBe(false);
    expect(getPreset("lmstudio")?.needsApiKey).toBe(false);
    expect(getPreset("deepseek")?.needsApiKey).toBe(true);
  });

  it("defaults to OpenAI-compatible, not Anthropic", () => {
    // Most third-party gateways speak this dialect; a new user is likelier to
    // have an OpenAI-style key than an Anthropic one.
    expect(getPreset("custom")?.apiFormat).toBe("openai_chat");
    const counts = new Map<string, number>();
    for (const p of selectablePresets()) {
      counts.set(p.apiFormat, (counts.get(p.apiFormat) ?? 0) + 1);
    }
    expect((counts.get("openai_chat") ?? 0) > (counts.get("anthropic") ?? 0)).toBe(true);
  });

  it("offers only presets that are not retired", () => {
    for (const p of selectablePresets()) expect(p.deprecated).toBeUndefined();
  });

  it("returns null for an unknown preset rather than inventing one", () => {
    expect(getPreset("nope")).toBeNull();
  });
});

describe("custom API protocols", () => {
  it.each([
    ["openai_chat", "openai-completions"],
    ["openai_responses", "openai-responses"],
    ["anthropic", "anthropic-messages"],
    ["gemini", "google-generative-ai"],
  ] as const)("maps %s to Pi API %s", (format, api) => {
    expect(isApiFormat(format)).toBe(true);
    expect(piApiForFormat(format)).toBe(api);
  });
});

describe("newChannel", () => {
  it("fills the fields a user would not think to change", () => {
    const preset = getPreset("deepseek")!;
    const c = newChannel(preset, "id-1");
    expect(c.presetId).toBe("deepseek");
    expect(c.baseUrl).toBe(preset.baseUrl);
    expect(c.apiFormat).toBe("openai_chat");
    expect(c.model).toBe(preset.defaultModel);
  });

  it("gives each channel its own credential key", () => {
    // Two accounts on one host must stay separate; a shared key would make the
    // second channel silently use the first one's secret.
    const preset = getPreset("deepseek")!;
    const a = newChannel(preset, "a");
    const b = newChannel(preset, "b");
    expect(a.credentialKey).not.toBe(b.credentialKey);
  });
});

describe("newPiChannel", () => {
  it("uses Pi's provider id and a catalog model", () => {
    const channel = newPiChannel({
      id: "github-copilot",
      name: "GitHub Copilot",
      baseUrl: "https://api.githubcopilot.com",
      models: [{ id: "gpt-4o" }],
    }, "pi-github-copilot");

    expect(channel.piProviderId).toBe("github-copilot");
    expect(channel.model).toBe("gpt-4o");
    expect(channel.credentialKey).toBe("pi_provider_github-copilot");
    expect(channel.presetId).toBe("pi_builtin");
  });
});

describe("normalizeImage", () => {
  it("drops an image config whose switch is off", () => {
    // An explicit switch, not "model is non-empty": otherwise a paste into the
    // model field silently turns drawing on, and a user cannot turn it off
    // without deleting text they may still need.
    expect(normalizeImage({ enabled: false, model: "dall-e-3" })).toBeUndefined();
    expect(normalizeImage(undefined)).toBeUndefined();
  });

  it("drops an enabled config with no model", () => {
    // Enabled but blank cannot draw anything; keeping it would be a switch that
    // does nothing.
    expect(normalizeImage({ enabled: true })).toBeUndefined();
    expect(normalizeImage({ enabled: true, model: "   " })).toBeUndefined();
  });

  it("defaults the protocol and keeps overrides", () => {
    const img = normalizeImage({ enabled: true, model: "dall-e-3" })!;
    expect(img.protocol).toBe("openai_images");

    const custom = normalizeImage({
      enabled: true,
      model: "flux",
      protocol: "gemini_native",
      baseUrl: " https://img.example.com ",
    })!;
    expect(custom.protocol).toBe("gemini_native");
    expect(custom.baseUrl).toBe("https://img.example.com");
  });

  it("drops empty override strings instead of storing blanks", () => {
    const img = normalizeImage({ enabled: true, model: "m", baseUrl: "  ", credentialKey: "" })!;
    expect("baseUrl" in img).toBe(false);
    expect("credentialKey" in img).toBe(false);
  });
});

describe("resolveChannel", () => {
  const config: ChannelConfig = {
    channels: [ch({ id: "a", name: "A" }), ch({ id: "b", name: "B" })],
    activeId: "a",
  };

  it("prefers the channel set on the agent", () => {
    expect(resolveChannel(config, "b")?.name).toBe("B");
  });

  it("prefers a channel selected for the active conversation", () => {
    expect(resolveChannel(config, "a", "b")?.name).toBe("B");
  });

  it("falls back to the active channel when the agent has none", () => {
    // A user with one key should configure one channel, not four.
    expect(resolveChannel(config, null)?.name).toBe("A");
    expect(resolveChannel(config, undefined)?.name).toBe("A");
  });

  it("falls back to active when the agent points at a deleted channel", () => {
    // A dangling id must not strand the agent with no model at all.
    expect(resolveChannel(config, "gone")?.name).toBe("A");
  });

  it("returns null when nothing is configured", () => {
    // First run is a state to explain, not an error to throw.
    expect(resolveChannel(emptyChannelConfig(), "a")).toBeNull();
    expect(resolveChannel({ channels: [ch()], activeId: null }, "gone")).toBeNull();
  });
});

describe("findChannel", () => {
  it("returns null for a null id instead of the first channel", () => {
    const config: ChannelConfig = { channels: [ch()], activeId: "a" };
    expect(findChannel(config, null)).toBeNull();
  });
});

describe("createCredentialStore", () => {
  it("persists a value and reads it back", () => {
    const store = createCredentialStore(path.join(tmp, "cred.json"));
    store.set("channel:a", "sk-test");
    expect(store.get("channel:a")).toBe("sk-test");
    expect(store.has("channel:a")).toBe(true);
  });

  it("returns undefined for a missing key", () => {
    const store = createCredentialStore(path.join(tmp, "cred.json"));
    expect(store.get("nope")).toBeUndefined();
    expect(store.has("nope")).toBe(false);
  });

  it("survives a corrupt file", () => {
    const file = path.join(tmp, "bad.json");
    fs.writeFileSync(file, "not json");
    const store = createCredentialStore(file);
    expect(store.get("x")).toBeUndefined();
  });

  it("removes one credential without changing the rest", () => {
    const store = createCredentialStore(path.join(tmp, "delete.json"));
    store.set("channel:one", "secret-one");
    store.set("channel:two", "secret-two");
    store.delete("channel:one");

    expect(store.get("channel:one")).toBeUndefined();
    expect(store.get("channel:two")).toBe("secret-two");
  });
});
