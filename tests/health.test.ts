import { describe, it, expect } from "vitest";
import { probeSpec } from "../src/core/health";
import type { Channel } from "../src/core/models";

const spec = (over: Partial<Channel> = {}): Channel => ({
  id: "c",
  presetId: "ollama",
  name: "Ollama",
  baseUrl: "http://127.0.0.1:11434",
  apiFormat: "anthropic",
  auth: "both_with_empty_key",
  credentialKey: "channel:c",
  model: "qwen2.5:7b",
  ...over,
});

describe("probeSpec", () => {
  it("reports a reachable local server as healthy", async () => {
    const fake = (async () => new Response("{}", { status: 200 })) as unknown as typeof fetch;
    const r = await probeSpec(spec(), fake);
    expect(r.ok).toBe(true);
  });

  it("does not demand a key from a preset that needs none", async () => {
    // Ollama has no secret. Asking for one is the fastest way to convince the user
    // that this cannot work.
    const fake = (async () => new Response("{}", { status: 200 })) as unknown as typeof fetch;
    const r = await probeSpec(spec(), fake);
    expect(r.ok).toBe(true);
    expect(r.detail).not.toContain("API Key");
  });

  it("reports an unreachable server with the cause and the fix", async () => {
    const fake = (async () => {
      throw new Error("ECONNREFUSED");
    }) as unknown as typeof fetch;
    const r = await probeSpec(spec(), fake);
    expect(r.ok).toBe(false);
    // A user who sees "未运行" still does not know whether to start it or check a
    // port, so the message names both the reason and the address.
    expect(r.detail).toContain("127.0.0.1:11434");
  });

  it("reports a non-200 response as unavailable", async () => {
    const fake = (async () => new Response("nope", { status: 500 })) as unknown as typeof fetch;
    const r = await probeSpec(spec(), fake);
    expect(r.ok).toBe(false);
    expect(r.detail).toContain("500");
  });

  it("refuses to judge a hosted channel without a key", async () => {
    const r = await probeSpec(
      spec({ presetId: "deepseek", baseUrl: "https://api.deepseek.com/v1", auth: "bearer" }),
    );
    expect(r.ok).toBe(false);
    expect(r.detail).toContain("API Key");
  });

  it("refuses to judge a channel with no base URL", async () => {
    const r = await probeSpec(spec({ baseUrl: "" }));
    expect(r.ok).toBe(false);
    expect(r.detail).toContain("Base URL");
  });

  it("strips a trailing slash before building the probe url", async () => {
    let seen = "";
    const fake = (async (url: string) => {
      seen = String(url);
      return new Response("{}", { status: 200 });
    }) as unknown as typeof fetch;
    await probeSpec(spec({ baseUrl: "http://127.0.0.1:11434/", presetId: "custom", auth: "bearer" }), fake, "k");
    // The custom preset lists models on /models, which is the ordinary case.
    expect(seen).toBe("http://127.0.0.1:11434/models");
  });

  it("sends the Anthropic key as x-api-key, not as a bearer token", async () => {
    // A gateway rejects the wrong header with 401, which reads as a bad key.
    let headers: Record<string, string> = {};
    const fake = (async (_u: string, init?: RequestInit) => {
      headers = (init?.headers ?? {}) as Record<string, string>;
      return new Response("{}", { status: 200 });
    }) as unknown as typeof fetch;
    await probeSpec(
      spec({ presetId: "anthropic", baseUrl: "https://api.anthropic.com/v1", auth: "x_api_key" }),
      fake,
      "sk-ant",
    );
    expect(headers["x-api-key"]).toBe("sk-ant");
    expect(headers.authorization).toBeUndefined();
  });

  it("sends a bearer token for the OpenAI-compatible default", async () => {
    let headers: Record<string, string> = {};
    const fake = (async (_u: string, init?: RequestInit) => {
      headers = (init?.headers ?? {}) as Record<string, string>;
      return new Response("{}", { status: 200 });
    }) as unknown as typeof fetch;
    await probeSpec(
      spec({ presetId: "deepseek", baseUrl: "https://api.deepseek.com/v1", auth: "bearer" }),
      fake,
      "sk-x",
    );
    expect(headers.authorization).toBe("Bearer sk-x");
  });
});
