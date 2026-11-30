import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServer, type Server } from "node:http";
import { AGENTS } from "../src/core/agents";
import { runAgentTurn } from "../src/main/chat";
import type { ApiFormat, Channel } from "../src/core/models";

type SeenRequest = {
  method: string;
  url: string;
  headers: Record<string, string | string[] | undefined>;
  body: Record<string, unknown>;
};

let server: Server;
let baseUrl = "";
let seen: SeenRequest[] = [];
let responseMode: "error" | "reasoning-stream" | "zero-usage" | "reject-reasoning-once" | "reject-cache-once" = "error";
let rejectedReasoning = false;
let rejectedCache = false;

beforeAll(async () => {
  server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      let body: Record<string, unknown> = {};
      try {
        body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      } catch {
        // A malformed or non-JSON request remains visible to the assertions.
      }
      seen.push({
        method: req.method ?? "",
        url: req.url ?? "",
        headers: req.headers,
        body,
      });

      if (responseMode === "reject-cache-once" && body.prompt_cache_key && !rejectedCache) {
        rejectedCache = true;
        res.writeHead(400, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: { message: "Unsupported parameter: prompt_cache_key", param: "prompt_cache_key" } }));
        return;
      }
      if (responseMode === "reasoning-stream" || responseMode === "zero-usage" || responseMode === "reject-reasoning-once" || responseMode === "reject-cache-once") {
        if (responseMode === "reject-reasoning-once" && body.reasoning_effort && !rejectedReasoning) {
          rejectedReasoning = true;
          res.writeHead(400, { "content-type": "application/json" });
          res.end(JSON.stringify({ error: { message: "Unsupported parameter: reasoning_effort", param: "reasoning_effort" } }));
          return;
        }
        res.writeHead(200, { "content-type": "text/event-stream" });
        const usage = responseMode === "zero-usage"
          ? { prompt_tokens: 0, prompt_tokens_details: { cached_tokens: 0 }, completion_tokens: 0 }
          : { prompt_tokens: 10, prompt_tokens_details: { cached_tokens: 4 }, completion_tokens: 5 };
        res.end([
          `data: ${JSON.stringify({ choices: [{ delta: { reasoning_content: "先核对条件。" } }] })}`,
          `data: ${JSON.stringify({ choices: [{ delta: { content: "完成。" } }] })}`,
          `data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: "stop" }], usage })}`,
          "data: [DONE]",
          "",
        ].join("\n\n"));
        return;
      }

      res.writeHead(400, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: { message: "test credential rejected" } }));
    });
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("local test server did not bind");
  baseUrl = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
});

describe("Pi stream request contracts", () => {
  it.each([
    {
      format: "openai_chat" as const,
      path: "/v1/chat/completions",
      check: (request: SeenRequest) => {
        expect(request.body).toMatchObject({ model: "sample-model", stream: true });
        expect(request.body.messages).toBeInstanceOf(Array);
        expect(request.headers.authorization).toBe("Bearer test-secret");
      },
    },
    {
      format: "openai_responses" as const,
      path: "/v1/responses",
      check: (request: SeenRequest) => {
        expect(request.body).toMatchObject({ model: "sample-model", stream: true });
        expect(request.body.input).toBeDefined();
        expect(request.headers.authorization).toBe("Bearer test-secret");
      },
    },
    {
      format: "anthropic" as const,
      path: "/v1/messages",
      check: (request: SeenRequest) => {
        expect(request.body).toMatchObject({ model: "sample-model", stream: true });
        expect(request.body.messages).toBeInstanceOf(Array);
        expect(request.headers["x-api-key"]).toBe("test-secret");
        expect(request.headers.authorization).toBeUndefined();
        expect(request.headers["anthropic-version"]).toBeTruthy();
      },
    },
    {
      format: "gemini" as const,
      path: "/v1beta/models/sample-model:streamGenerateContent",
      check: (request: SeenRequest) => {
        expect(request.body.contents).toBeInstanceOf(Array);
        expect(request.body.generationConfig).toBeDefined();
        expect(request.headers.authorization).toBeUndefined();
        expect(
          new URL(request.url, baseUrl).searchParams.get("key") ?? request.headers["x-goog-api-key"],
        ).toBe("test-secret");
      },
    },
  ])("sends a valid $format request to its native endpoint", async ({ format, path, check }) => {
    seen = [];
    const channel: Channel = {
      id: `local-${format}`,
      presetId: "custom",
      name: "Local contract test",
      baseUrl: `${baseUrl}${format === "gemini" ? "/v1beta" : "/v1"}`,
      apiFormat: format as ApiFormat,
      auth: format === "anthropic" ? "x_api_key" : "bearer",
      credentialKey: `channel:local-${format}`,
      model: "sample-model",
    };
    const errors: string[] = [];

    await expect(
      runAgentTurn(
        {
          agent: AGENTS[0]!,
          skills: { "humanize-zh": "rewrite faithfully", "tone-academic": "keep facts" },
          workspace: process.cwd(),
          onDelta: () => {},
          onDone: () => {},
          onError: (message) => errors.push(message),
        },
        "hello",
        [],
        "test-secret",
        channel,
      ),
    ).rejects.toThrow();

    expect(errors.length).toBeGreaterThan(0);
    expect(seen).toHaveLength(1);
    expect(seen[0]!.method).toBe("POST");
    expect(new URL(seen[0]!.url, baseUrl).pathname).toBe(path);
    check(seen[0]!);
  }, 20_000);

  it("sends the selected reasoning effort and returns provider thinking and cache usage", async () => {
    seen = [];
    responseMode = "reasoning-stream";
    const thoughts: string[] = [];
    const deltas: string[] = [];
    const usages: Record<string, number>[] = [];
    const channel: Channel = {
      id: "local-reasoning",
      presetId: "custom",
      name: "Reasoning contract test",
      baseUrl: `${baseUrl}/v1`,
      apiFormat: "openai_chat",
      auth: "bearer",
      credentialKey: "channel:local-reasoning",
      model: "gpt-6.1-sol",
      reasoningSupport: "supported",
    };

    const reply = await runAgentTurn(
      {
        agent: AGENTS[0]!,
        skills: {},
        workspace: process.cwd(),
        sessionId: "session-cache-test",
        onDelta: (chunk) => deltas.push(chunk),
        onThinkingDelta: (chunk) => thoughts.push(chunk),
        onUsage: (usage) => usages.push(usage),
        onDone: () => {},
        onError: (message) => { throw new Error(message); },
      },
      "hello",
      [],
      "test-secret",
      channel,
      undefined,
      "high",
    );

    expect(reply).toBe("完成。");
    expect(seen[0]!.body.reasoning_effort).toBe("high");
    expect(deltas.join("")).toBe("完成。");
    expect(thoughts.join("")).toBe("先核对条件。");
    expect(usages.at(-1)).toMatchObject({ input: 6, output: 5, cacheRead: 4, totalTokens: 15 });
  }, 20_000);

  it("pins custom OpenAI-compatible requests to a stable prompt cache key", async () => {
    seen = [];
    responseMode = "reasoning-stream";
    const channel: Channel = {
      id: "local-cache-key",
      presetId: "custom",
      name: "Cache key contract test",
      baseUrl: `${baseUrl}/v1`,
      apiFormat: "openai_chat",
      auth: "bearer",
      credentialKey: "channel:local-cache-key",
      model: "sample-model",
      reasoningSupport: "unsupported",
    };

    await runAgentTurn(
      {
        agent: AGENTS[0]!,
        skills: {},
        workspace: process.cwd(),
        sessionId: "session-cache-key",
        onDelta: () => {},
        onDone: () => {},
        onError: (message) => { throw new Error(message); },
      },
      "hello",
      [],
      "test-secret",
      channel,
    );

    expect(seen).toHaveLength(1);
    expect(seen[0]!.body.prompt_cache_key).toBe("session-cache-key");
    expect(seen[0]!.headers["x-client-request-id"]).toBe("session-cache-key");
    expect(seen[0]!.headers["x-session-affinity"]).toBe("session-cache-key");

    // A new turn in the same conversation must reuse the exact same cache
    // identity; rotating it here would make every provider cache a miss.
    await runAgentTurn(
      {
        agent: AGENTS[0]!,
        skills: {},
        workspace: process.cwd(),
        sessionId: "session-cache-key",
        onDelta: () => {},
        onDone: () => {},
        onError: (message) => { throw new Error(message); },
      },
      "follow up",
      [{ role: "user", text: "hello" }, { role: "assistant", text: "完成。" }],
      "test-secret",
      channel,
    );

    expect(seen).toHaveLength(2);
    expect(seen[1]!.body.prompt_cache_key).toBe("session-cache-key");
    expect(seen[1]!.headers["x-client-request-id"]).toBe("session-cache-key");
    expect(seen[1]!.headers["x-session-affinity"]).toBe("session-cache-key");
  }, 20_000);

  it("retries once without cache fields when a gateway rejects the cache key", async () => {
    seen = [];
    responseMode = "reject-cache-once";
    rejectedCache = false;
    const notices: string[] = [];
    const channel: Channel = {
      id: "local-cache-fallback",
      presetId: "custom",
      name: "Cache fallback contract test",
      baseUrl: `${baseUrl}/v1`,
      apiFormat: "openai_chat",
      auth: "bearer",
      credentialKey: "channel:local-cache-fallback",
      model: "sample-model",
      reasoningSupport: "unsupported",
    };

    await expect(runAgentTurn(
      {
        agent: AGENTS[0]!,
        skills: {},
        workspace: process.cwd(),
        sessionId: "session-cache-fallback",
        onDelta: () => {},
        onCompatibilityNotice: (notice) => notices.push(notice),
        onDone: () => {},
        onError: (message) => { throw new Error(message); },
      },
      "hello",
      [],
      "test-secret",
      channel,
    )).resolves.toBe("完成。");

    expect(seen).toHaveLength(2);
    expect(seen[0]!.body.prompt_cache_key).toBe("session-cache-fallback");
    expect(seen[1]!.body.prompt_cache_key).toBeUndefined();
    expect(seen[1]!.headers["x-client-request-id"]).toBeUndefined();
    expect(notices).toHaveLength(1);
  }, 20_000);

  it("retries once without a reasoning field when a gateway explicitly rejects it", async () => {
    seen = [];
    responseMode = "reject-reasoning-once";
    rejectedReasoning = false;
    const notices: string[] = [];
    const errors: string[] = [];
    const channel: Channel = {
      id: "local-fallback",
      presetId: "custom",
      name: "Fallback contract test",
      baseUrl: `${baseUrl}/v1`,
      apiFormat: "openai_chat",
      auth: "bearer",
      credentialKey: "channel:local-fallback",
      model: "gpt-6.1-sol",
    };

    await expect(runAgentTurn(
      {
        agent: AGENTS[0]!,
        skills: {},
        workspace: process.cwd(),
        onDelta: () => {},
        onCompatibilityNotice: (notice) => notices.push(notice),
        onDone: () => {},
        onError: (message) => errors.push(message),
      },
      "hello",
      [],
      "test-secret",
      channel,
      undefined,
      "high",
    )).resolves.toBe("完成。");

    expect(seen).toHaveLength(2);
    expect(seen[0]!.body.reasoning_effort).toBe("high");
    expect(seen[1]!.body.reasoning_effort).toBeUndefined();
    expect(notices).toHaveLength(1);
    expect(errors).toEqual([]);

    await runAgentTurn(
      {
        agent: AGENTS[0]!,
        skills: {},
        workspace: process.cwd(),
        onDelta: () => {},
        onDone: () => {},
        onError: (message) => { throw new Error(message); },
      },
      "hello again",
      [],
      "test-secret",
      channel,
      undefined,
      "high",
    );
    expect(seen).toHaveLength(3);
    expect(seen[2]!.body.reasoning_effort).toBeUndefined();
  }, 20_000);

  it("keeps an explicitly reported zero usage instead of treating it as missing", async () => {
    seen = [];
    responseMode = "zero-usage";
    let finalUsage: Record<string, number> | undefined;
    const channel: Channel = {
      id: "local-zero-usage",
      presetId: "custom",
      name: "Zero usage contract test",
      baseUrl: `${baseUrl}/v1`,
      apiFormat: "openai_chat",
      auth: "bearer",
      credentialKey: "channel:local-zero-usage",
      model: "sample-model",
      reasoningSupport: "unsupported",
    };

    await expect(runAgentTurn(
      {
        agent: AGENTS[0]!,
        skills: {},
        workspace: process.cwd(),
        onDelta: () => {},
        onDone: (_reply, result) => { finalUsage = result?.usage as Record<string, number> | undefined; },
        onError: (message) => { throw new Error(message); },
      },
      "hello",
      [],
      "test-secret",
      channel,
    )).resolves.toBe("完成。");

    expect(finalUsage).toEqual({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, reasoning: 0 });
  }, 20_000);
});
