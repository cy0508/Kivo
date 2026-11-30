import { describe, it, expect } from "vitest";
import { visionModelOf, type Channel } from "../src/core/models";
import { declaresImageInput, modelInputFor } from "../src/core/visionDeclaration";

/**
 * Declaring image support to the provider.
 *
 * The settings form says "留空则与主模型相同" (leave it empty and the main model
 * is used). The attachment check honoured that, but the provider registration
 * did not: it read the raw `visionModel` field, so an empty box declared
 * `input: ["text"]` and pi-ai downgraded every image to the placeholder
 * "(image omitted: model does not support images)".
 *
 * Nothing threw. The model simply answered that it could not see the picture,
 * which reads like a model limitation rather than a configuration bug.
 */

const base: Channel = {
  id: "ch-1",
  presetId: "custom",
  name: "自定义",
  baseUrl: "https://example.invalid/v1",
  apiFormat: "openai_chat",
  auth: "bearer",
  credentialKey: "channel:ch-1",
  model: "deepseek-v4.1-flash",
};

describe("declaresImageInput", () => {
  it("declares image support when visionModel is empty, because it falls back to the main model", () => {
    expect(declaresImageInput({ ...base, visionModel: undefined })).toBe(true);
  });

  it("declares image support when visionModel is only whitespace", () => {
    expect(declaresImageInput({ ...base, visionModel: "   " })).toBe(true);
  });

  it("declares image support when visionModel names a different model", () => {
    expect(declaresImageInput({ ...base, visionModel: "qwen-vl-max" })).toBe(true);
  });

  it("declares image support for a channel with no model at all, rather than claiming none", () => {
    // An empty model name is caught earlier with its own message. Declaring
    // "text only" here would surface as a vision problem instead.
    expect(declaresImageInput({ ...base, model: "", visionModel: undefined })).toBe(true);
  });
});

describe("modelInputFor", () => {
  it("always includes image alongside text", () => {
    expect(modelInputFor({ ...base, visionModel: undefined })).toEqual(["text", "image"]);
  });

  it("agrees with visionModelOf on which model answers", () => {
    const fallback = { ...base, visionModel: undefined };
    expect(visionModelOf(fallback)).toBe("deepseek-v4.1-flash");
    expect(modelInputFor(fallback)).toContain("image");
  });
});
