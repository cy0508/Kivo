import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServer, type Server } from "node:http";
import { runAgentTurn } from "../src/main/chat";
import { getAgent } from "../src/core/agents";

let server: Server;
let baseUrl = "";

beforeAll(async () => {
  server = createServer((_req, res) => {
    res.writeHead(200, { "content-type": "text/event-stream" });
    res.end([
      'data: {"choices":[{"delta":{"role":"assistant"},"finish_reason":null}]}\n\n',
      'data: {"choices":[{"delta":{"content":"收到"},"finish_reason":null}]}\n\n',
      'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\n',
      "data: [DONE]\n\n",
    ].join(""));
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("local test server did not bind");
  baseUrl = `http://127.0.0.1:${address.port}/v1`;
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
});

describe("Pi Agent history contract", () => {
  it.each([
    ["fresh conversation", []],
    ["prior user message", [{ role: "user" as const, text: "你好" }]],
    [
      "prior user and assistant messages",
      [
        { role: "user" as const, text: "你好" },
        { role: "assistant" as const, text: "你好，有什么可以帮你？" },
      ],
    ],
  ])("handles %s", async (_label, history) => {
    const reply = await runAgentTurn(
      {
        agent: getAgent("humanize"),
        skills: {},
        workspace: process.cwd(),
        onDelta: () => {},
        onDone: () => {},
        onError: () => {},
      },
      "继续回答",
      history,
      "test-key",
      {
        id: "history-contract",
        presetId: "custom",
        name: "Local test",
        apiFormat: "openai_chat",
        auth: "bearer",
        model: "test-model",
        baseUrl,
        credentialKey: "channel:history-contract",
      },
    );

    expect(reply).toBe("收到");
  }, 20_000);
});
