import { describe, it, expect } from "vitest";
import { explainProviderError } from "../src/core/providerErrors";

/**
 * Provider error copy.
 *
 * These strings are the only thing standing between "本次生成失败：Provider is not
 * configured: unix" and a user who knows what to do next. Each case below is a
 * real message an SDK produced.
 */

const context = { channelName: "自定义", baseUrl: "https://api.example.com/v1", model: "deepseek-v4.1-flash" };

describe("missing key", () => {
  it("explains that keys do not travel with the installer", () => {
    const text = explainProviderError("Provider is not configured: unix", context);
    expect(text).toContain("没有保存 API Key");
    expect(text).toContain("设置 → 模型 → 自定义");
    expect(text).toContain("换电脑");
    // The internal provider id must not survive into the transcript.
    expect(text).not.toContain("unix");
  });
});

describe("key that this machine cannot read", () => {
  it("wins over the generic not-configured message", () => {
    const text = explainProviderError("Provider is not configured: unix", {
      ...context,
      keyState: "unreadable",
    });
    expect(text).toContain("读不出来");
    expect(text).toContain("换一台机器就解不开");
    expect(text).not.toContain("还没有保存");
  });
});

describe("response that is not a stream", () => {
  it("lists the likely causes and the endpoint actually used", () => {
    const text = explainProviderError(
      "Error reading response: malformed server-sent event JSON.",
      context,
    );
    expect(text).toContain("不是流式数据");
    expect(text).toContain("/v1");
    expect(text).toContain(context.baseUrl);
    expect(text).toContain(context.model);
  });
});

describe("other failures", () => {
  it("names an invalid key as an auth problem", () => {
    expect(explainProviderError("401 Unauthorized: invalid_api_key", context)).toContain("密钥无效");
  });

  it("points at the model name for a 404", () => {
    const text = explainProviderError("404 model not found: deepseek-v4.1-flash", context);
    expect(text).toContain("找不到模型");
    expect(text).toContain(context.model);
  });

  it("turns a dead endpoint into a network hint", () => {
    const text = explainProviderError("fetch failed: ECONNREFUSED 127.0.0.1:11434", context);
    expect(text).toContain("连不上");
    expect(text).toContain("Ollama");
  });

  it("explains a model that cannot take images", () => {
    const text = explainProviderError("400 invalid_request_error: this model does not support image input", context);
    expect(text).toContain("不接受图片");
    expect(text).toContain("视觉模型");
  });

  it("leaves an unknown error untouched", () => {
    const raw = "模型未注册: gpt-x";
    expect(explainProviderError(raw, context)).toBe(raw);
  });
});
