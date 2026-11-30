import { describe, expect, it, vi } from "vitest";
import { AGENTS } from "../src/core/agents";
import type { Channel } from "../src/core/models";
import { runAgentTurn } from "../src/main/chat";

const { capturedState } = vi.hoisted(() => ({ capturedState: { value: undefined as any } }));

vi.mock("@earendil-works/pi-agent-core", () => ({
  Agent: class {
    constructor(options: { initialState: unknown }) {
      capturedState.value = options.initialState;
    }
    subscribe() {
      return () => {};
    }
    async prompt() {}
    async abort() {}
  },
}));

describe("reasoning level wiring", () => {
  it("passes the selected level into the Pi agent state", async () => {
    capturedState.value = undefined;
    const model = { id: "reasoning-model", reasoning: true };
    const runtime = { models: { streamSimple: vi.fn() }, model };
    const providers = { chatRuntime: vi.fn(async () => runtime) };
    const channel: Channel = {
      id: "pi-reasoning",
      presetId: "custom",
      piProviderId: "test-provider",
      name: "Reasoning test",
      baseUrl: "https://example.test",
      apiFormat: "openai_chat",
      auth: "bearer",
      credentialKey: "channel:test",
      model: model.id,
    };

    await runAgentTurn(
      {
        agent: AGENTS[0]!,
        skills: {},
        workspace: process.cwd(),
        onDelta: () => {},
        onDone: () => {},
        onError: () => {},
      },
      "hello",
      [],
      undefined,
      channel,
      providers as never,
      "xhigh",
    );

    expect(capturedState.value).toMatchObject({ thinkingLevel: "xhigh" });
    expect(providers.chatRuntime).toHaveBeenCalledWith("test-provider", "reasoning-model");
  });
});
