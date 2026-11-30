import { describe, it, expect } from "vitest";
import {
  requireId,
  requireOptionalId,
  requireCredentialKey,
  requireCredentialValue,
  requireTitle,
  requireKeepCount,
  requirePrompt,
  MAX_PROMPT_LENGTH,
  requirePatchObject,
  requireImageGenerationRequest,
  MAX_TITLE_LENGTH,
} from "../src/core/ipcGuards";

describe("requireId", () => {
  it("accepts a generated id", () => {
    expect(requireId("abc123")).toBe("abc123");
    expect(requireId("a-b_c")).toBe("a-b_c");
  });

  it("rejects undefined and null rather than coercing", () => {
    expect(() => requireId(undefined)).toThrow(/缺少/);
    expect(() => requireId(null)).toThrow(/缺少/);
  });

  it("rejects an empty or blank id", () => {
    expect(() => requireId("")).toThrow();
    expect(() => requireId("   ")).toThrow();
  });

  it("rejects a path-like id", () => {
    // This is the attack the pattern exists for: an id that walks out of the
    // sessions directory.
    expect(() => requireId("../../settings")).toThrow(/格式非法/);
    expect(() => requireId("a/b")).toThrow();
    expect(() => requireId("C:\\x")).toThrow();
  });

  it("rejects an over-long id", () => {
    expect(() => requireId("a".repeat(65))).toThrow();
  });

  it("rejects a non-string", () => {
    expect(() => requireId(42)).toThrow();
    expect(() => requireId({})).toThrow();
  });
});

describe("requireOptionalId", () => {
  it("accepts only absent values as empty, not malformed ids", () => {
    expect(requireOptionalId(undefined)).toBeNull();
    expect(requireOptionalId(null)).toBeNull();
    expect(requireOptionalId("session_1")).toBe("session_1");
    expect(() => requireOptionalId("../../settings")).toThrow(/格式非法/);
  });
});

describe("requireCredentialKey", () => {
  it("accepts a lowercase slug", () => {
    expect(requireCredentialKey("openai")).toBe("openai");
    expect(requireCredentialKey("my-key_2")).toBe("my-key_2");
  });

  it("accepts namespaced channel credential keys", () => {
    expect(requireCredentialKey("channel:my-key_2")).toBe("channel:my-key_2");
  });

  it("rejects uppercase and punctuation", () => {
    expect(() => requireCredentialKey("OpenAI")).toThrow();
    expect(() => requireCredentialKey("a b")).toThrow();
    expect(() => requireCredentialKey("a.b")).toThrow();
  });
});

describe("requireCredentialValue", () => {
  it("trims a pasted key", () => {
    expect(requireCredentialValue("  sk-abc\n")).toBe("sk-abc");
  });

  it("rejects empty and whitespace-only values", () => {
    expect(() => requireCredentialValue("")).toThrow(/不能为空/);
    expect(() => requireCredentialValue("   ")).toThrow();
  });

  it("rejects a non-string", () => {
    expect(() => requireCredentialValue(undefined)).toThrow();
  });
});

describe("requireTitle", () => {
  it("trims and keeps a normal title", () => {
    expect(requireTitle("  课表整理 ")).toBe("课表整理");
  });

  it("truncates an over-long title", () => {
    const out = requireTitle("x".repeat(200));
    expect(out.length).toBe(MAX_TITLE_LENGTH);
  });

  it("rejects an empty title", () => {
    expect(() => requireTitle("   ")).toThrow(/不能为空/);
    expect(() => requireTitle(undefined)).toThrow();
  });
});

describe("requirePrompt", () => {
  it("accepts a normal message and rejects oversized input", () => {
    expect(requirePrompt("  hello ")).toBe("  hello ");
    expect(() => requirePrompt("x".repeat(MAX_PROMPT_LENGTH + 1))).toThrow(/不能超过/);
    expect(() => requirePrompt("   ")).toThrow(/为空/);
  });
});

describe("requireKeepCount", () => {
  it("accepts zero and positive integers", () => {
    expect(requireKeepCount(0)).toBe(0);
    expect(requireKeepCount(12)).toBe(12);
  });

  it("rejects negatives, fractions and non-numbers", () => {
    expect(() => requireKeepCount(-1)).toThrow();
    expect(() => requireKeepCount(1.5)).toThrow();
    expect(() => requireKeepCount("3")).toThrow();
    expect(() => requireKeepCount(undefined)).toThrow();
  });
});

describe("requirePatchObject", () => {
  it("returns an empty object for undefined", () => {
    expect(requirePatchObject(undefined)).toEqual({});
  });

  it("passes an object through", () => {
    expect(requirePatchObject({ theme: "light" })).toEqual({ theme: "light" });
  });

  it("rejects arrays, null and primitives", () => {
    expect(() => requirePatchObject([])).toThrow();
    expect(() => requirePatchObject(null)).toThrow();
    expect(() => requirePatchObject("x")).toThrow();
    expect(() => requirePatchObject(1)).toThrow();
  });
});

describe("requireImageGenerationRequest", () => {
  it("accepts a bounded image generation request with an optional reference", () => {
    expect(requireImageGenerationRequest({
      channelId: "ch-1", workspace: "C:/workspace", prompt: "draw",
      reference: { name: "ref.png", mediaType: "image/png", data: "aGVsbG8=" },
    })).toMatchObject({ channelId: "ch-1", prompt: "draw", reference: { mediaType: "image/png" } });
  });

  it("rejects malformed ids, blank prompts and oversized reference payloads", () => {
    expect(() => requireImageGenerationRequest({ channelId: "../settings", workspace: "x", prompt: "draw" })).toThrow();
    expect(() => requireImageGenerationRequest({ channelId: "ch-1", workspace: "x", prompt: " " })).toThrow();
    expect(() => requireImageGenerationRequest({
      channelId: "ch-1", workspace: "x", prompt: "draw",
      reference: { name: "x", mediaType: "image/png", data: "x".repeat(18 * 1024 * 1024) },
    })).toThrow(/过大/);
  });
});
