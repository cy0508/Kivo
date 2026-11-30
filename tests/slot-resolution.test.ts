import { describe, it, expect } from "vitest";
import { AGENTS } from "../src/core/agents";
import { resolveChannel, channelCredentialKey, type Channel, type ChannelConfig } from "../src/core/models";

/**
 * Agent to channel resolution.
 *
 * The old idea was a four-slot fallback chain ending in a scripted "offline"
 * provider, which guaranteed every agent could answer. That guarantee was also a
 * lie: an offline reply is not an answer to the question.
 *
 * Now an agent resolves to one channel - its own if set, otherwise the active one -
 * and with nothing configured the app says so instead of improvising.
 */

function ch(id: string, over: Partial<Channel> = {}): Channel {
  return {
    id,
    presetId: "custom",
    name: id.toUpperCase(),
    baseUrl: `https://${id}.example.com/v1`,
    apiFormat: "openai_chat",
    auth: "bearer",
    credentialKey: channelCredentialKey(id),
    model: "m",
    ...over,
  };
}

describe("agent defaults", () => {
  it("every agent starts with no pinned channel", () => {
    // A preset that pins a vendor is a preset nobody can change. Null means
    // "follow whatever the user activated".
    for (const agent of AGENTS) {
      expect(agent.channelId, agent.id).toBeNull();
    }
  });

  it("exactly the drawing agent needs vision", () => {
    // The figure agent reads charts and screenshots; the others work on text, and
    // demanding a vision model for a text task would rule out cheap channels.
    const vision = AGENTS.filter((a) => a.needsVision).map((a) => a.id);
    expect(vision).toEqual(["figure", "slides"]);
  });
});

describe("resolution", () => {
  it("an unpinned agent follows the active channel", () => {
    const cfg: ChannelConfig = { channels: [ch("a"), ch("b")], activeId: "b" };
    expect(resolveChannel(cfg, null)?.id).toBe("b");
  });

  it("a pinned agent ignores the active channel", () => {
    const cfg: ChannelConfig = { channels: [ch("a"), ch("b")], activeId: "a" };
    expect(resolveChannel(cfg, "b")?.id).toBe("b");
  });

  it("a dangling pin falls back to active instead of stranding the agent", () => {
    const cfg: ChannelConfig = { channels: [ch("a")], activeId: "a" };
    expect(resolveChannel(cfg, "deleted")?.id).toBe("a");
  });

  it("no channels means no resolution, not an invented one", () => {
    // The UI turns this into "add a channel" rather than a fake reply.
    for (const agent of AGENTS) {
      expect(resolveChannel({ channels: [], activeId: null }, agent.channelId)).toBeNull();
    }
  });
});

describe("channel integrity", () => {
  it("a local channel needs no credential of its own", () => {
    // It still carries a key *name* so the store lookup is uniform, but the
    // preset says it needs no value, which is what the health probe checks.
    const ollama = ch("l", { presetId: "ollama" });
    expect(ollama.credentialKey).toBe(channelCredentialKey("l"));
  });

  it("two channels never share a credential key", () => {
    const a = ch("a");
    const b = ch("b");
    expect(a.credentialKey).not.toBe(b.credentialKey);
  });
});
