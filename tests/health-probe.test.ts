import { describe, it, expect } from "vitest";
import { fetchModels, probeSpec } from "../src/core/health";
import type { Channel } from "../src/core/models";

/**
 * Connection probing.
 *
 * The failure this guards against is a probe that reports success without
 * contacting anything. A green badge for a channel that cannot answer is worse
 * than no badge: the user configures it, saves, and then gets a turn that never
 * answers.
 */

function spec(overrides: Partial<Channel> = {}): Channel {
  return {
    id: "c",
    presetId: "deepseek",
    name: "DeepSeek",
    baseUrl: "https://api.example.com/v1",
    apiFormat: "openai_chat",
    auth: "bearer",
    credentialKey: "channel:c",
    model: "gpt-4o-mini",
    ...overrides,
  };
}

/** A fetch stand-in that records what was called. */
function fakeFetch(handler: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  const calls: { url: string; init?: RequestInit }[] = [];
  const impl = (async (input: any, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, init });
    return handler(url, init);
  }) as unknown as typeof fetch;
  return { impl, calls };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("no request without the information to make one", () => {
  it("refuses a hosted channel with no key", async () => {
    const { impl, calls } = fakeFetch(() => json({}));
    const result = await probeSpec(spec(), impl, undefined);
    expect(result.ok).toBe(false);
    expect(result.detail).toContain("API Key");
    // Refusing before the request is the point: a 401 from the gateway would read
    // as "your key is wrong" rather than "you have not set one".
    expect(calls).toHaveLength(0);
  });

  it("refuses with no base url", async () => {
    const { impl } = fakeFetch(() => json({}));
    const result = await probeSpec(spec({ baseUrl: "" }), impl, "k");
    expect(result.ok).toBe(false);
    expect(result.detail).toContain("Base URL");
  });
});

describe("a local channel needs no secret", () => {
  it("probes without a key", async () => {
    const { impl, calls } = fakeFetch(() => json({}));
    const result = await probeSpec(spec({ presetId: "ollama", auth: "both_with_empty_key" }), impl);
    expect(result.ok).toBe(true);
    expect(calls).toHaveLength(1);
  });
});

describe("hosted channels", () => {
  it("actually sends a request", async () => {
    const { impl, calls } = fakeFetch(() => json({ data: [{ id: "gpt-4o-mini" }] }));
    const result = await probeSpec(spec(), impl, "sk-test");
    expect(result.ok).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe("https://api.example.com/v1/models");
    expect((calls[0]!.init?.headers as any).authorization).toBe("Bearer sk-test");
  });

  it("names the cause for a bad key", async () => {
    const { impl } = fakeFetch(() => json({ error: "nope" }, 401));
    const result = await probeSpec(spec(), impl, "bad");
    expect(result.ok).toBe(false);
    expect(result.detail).toContain("鉴权失败");
  });

  it("warns when the model is not in the list", async () => {
    // A gateway that answers /models may still not serve the requested model.
    const { impl } = fakeFetch(() => json({ data: [{ id: "other-model" }] }));
    const result = await probeSpec(spec(), impl, "k");
    expect(result.ok).toBe(false);
    expect(result.detail).toContain("gpt-4o-mini");
  });

  it("reports a 404 with the base-url hint", async () => {
    // The most common cause is a missing /v1, and the status alone does not say so.
    const { impl } = fakeFetch(() => json({}, 404));
    const result = await probeSpec(spec(), impl, "k");
    expect(result.ok).toBe(false);
    expect(result.detail).toContain("Base URL");
  });
});

describe("auth strategies", () => {
  it("uses the header the channel's protocol needs", async () => {
    // Sending a bearer token to an Anthropic endpoint returns 401, which reads as a
    // bad key when the key is fine.
    const cases = [
      { auth: "x_api_key" as const, header: "x-api-key" },
      { auth: "bearer" as const, header: "authorization" },
    ];
    for (const { auth, header } of cases) {
      const { impl, calls } = fakeFetch(() => json({ data: [{ id: "gpt-4o-mini" }] }));
      await probeSpec(spec({ auth }), impl, "k");
      const sent = calls[0]!.init?.headers as Record<string, string>;
      expect(sent[header], auth).toBeTruthy();
    }
  });

  it("puts Google API keys in the query string and normalizes model names", async () => {
    let seenUrl = "";
    let seenHeaders: Record<string, string> = {};
    const fake = (async (input: any, init?: RequestInit) => {
      seenUrl = String(input);
      seenHeaders = (init?.headers ?? {}) as Record<string, string>;
      return new Response(JSON.stringify({ models: [{ name: "models/gemini-2.5-flash" }] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }) as unknown as typeof fetch;
    const google = spec({
      presetId: "gemini",
      apiFormat: "gemini",
      auth: "query_param",
      baseUrl: "https://generativelanguage.googleapis.com/v1beta",
      model: "gemini-2.5-flash",
    });

    const result = await fetchModels(google, fake, "key with spaces");

    expect(result).toEqual({ ok: true, models: ["gemini-2.5-flash"] });
    expect(seenUrl).toBe("https://generativelanguage.googleapis.com/v1beta/models?key=key+with+spaces");
    expect(seenHeaders.authorization).toBeUndefined();
  });
});
