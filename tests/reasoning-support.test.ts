import { describe, expect, it } from "vitest";
import { resolveReasoningSupport } from "../src/core/reasoningSupport";
import { readChannel } from "../src/core/settings";

describe("custom-channel reasoning compatibility", () => {
  it("recognizes common reasoning-capable model families in automatic mode", () => {
    expect(resolveReasoningSupport("auto", "gpt-6.1-sol", "openai_chat")).toBe(true);
    expect(resolveReasoningSupport("auto", "claude-4-sonnet", "anthropic")).toBe(true);
    expect(resolveReasoningSupport("auto", "gemini-2.5-pro", "gemini")).toBe(true);
  });

  it("does not assume an unknown model supports reasoning", () => {
    expect(resolveReasoningSupport("auto", "campus-chat", "openai_chat")).toBe(false);
  });

  it("honors explicit support and unsupported overrides", () => {
    expect(resolveReasoningSupport("supported", "campus-chat", "openai_chat")).toBe(true);
    expect(resolveReasoningSupport("unsupported", "gpt-6.1-sol", "openai_chat")).toBe(false);
  });

  it("loads the per-channel reasoning override from persisted settings", () => {
    const channel = readChannel({
      id: "channel-one",
      presetId: "custom",
      name: "Gateway",
      baseUrl: "https://gateway.example/v1",
      apiFormat: "openai_chat",
      auth: "bearer",
      credentialKey: "channel:one",
      model: "campus-chat",
      reasoningSupport: "supported",
    });
    expect(channel?.reasoningSupport).toBe("supported");
  });
});
