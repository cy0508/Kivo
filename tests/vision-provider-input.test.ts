import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * What `chat.ts` actually hands to pi-ai.
 *
 * pi-ai decides whether images reach the model from the model's `input` array.
 * `transform-messages.downgradeUnsupportedImages` silently replaces each image
 * block with "(image omitted: model does not support images)" when that array
 * lacks "image" — no error, so the model just claims it cannot see.
 *
 * These tests intercept `createProvider` and read the models array, so they pin
 * the real registration instead of the intent behind it.
 */

const captured: any[] = [];

vi.mock("@earendil-works/pi-ai", async () => {
  const actual: any = await vi.importActual("@earendil-works/pi-ai");
  return {
    ...actual,
    createProvider: (options: any) => {
      captured.push(options);
      return actual.createProvider(options);
    },
    createModels: (...args: any[]) => {
      const models = actual.createModels(...args);
      return models;
    },
  };
});

const { runAgentTurn } = await import("../src/main/chat");

function channelWith(overrides: Record<string, unknown>) {
  return {
    id: "ch-1",
    presetId: "custom",
    name: "自定义",
    baseUrl: "http://127.0.0.1:9/v1",
    apiFormat: "openai_chat",
    auth: "bearer",
    credentialKey: "channel:ch-1",
    model: "deepseek-v4.1-flash",
    ...overrides,
  } as any;
}

function deps() {
  return {
    agent: {
      id: "figure",
      name: "科研绘图",
      tagline: "t",
      tools: [],
      roots: [],
      needsVision: true,
      produces: "files",
    },
    skills: {},
    workspace: process.cwd(),
    onDelta: () => {},
    onDone: () => {},
    onError: () => {},
  } as any;
}

const png = {
  type: "image" as const,
  data: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  mimeType: "image/png",
};

beforeEach(() => {
  captured.length = 0;
});

describe("models array passed to createProvider", () => {
  it("includes image input when the vision field is empty", async () => {
    await expect(
      runAgentTurn(deps(), "看图", [], "k", channelWith({}), undefined, "off", [png]),
    ).rejects.toThrow();
    expect(captured).toHaveLength(1);
    const model = captured[0].models[0];
    expect(model.input).toContain("image");
  }, 30_000);

  it("includes image input when the vision field names another model", async () => {
    await expect(
      runAgentTurn(deps(), "看图", [], "k", channelWith({ visionModel: "qwen-vl-max" }), undefined, "off", [png]),
    ).rejects.toThrow();
    const model = captured[0].models[0];
    expect(model.input).toContain("image");
    // The request itself goes to the named vision model.
    expect(model.id).toBe("qwen-vl-max");
  }, 30_000);

  it("still routes a text-only turn to the channel's own model", async () => {
    await expect(
      runAgentTurn(deps(), "写字", [], "k", channelWith({}), undefined, "off", []),
    ).rejects.toThrow();
    const model = captured[0].models[0];
    expect(model.id).toBe("deepseek-v4.1-flash");
    expect(model.input).toContain("image");
  }, 30_000);
});
