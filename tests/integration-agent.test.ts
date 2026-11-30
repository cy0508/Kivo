import { describe, it, expect } from "vitest";
import { deflateSync } from "node:zlib";
import { runAgentTurn } from "../src/main/chat";
import { getAgent } from "../src/core/agents";
import { prepareAttachments } from "../src/core/attachments";

/**
 * Live-provider integration.
 *
 * Skipped unless UNIX_TEST_API_KEY is set, because a real turn costs money and
 * needs network. Keeping it in the suite anyway means the provider wiring is
 * exercised on demand instead of only being reasoned about.
 *
 * Run with:
 *   UNIX_TEST_API_KEY=sk-... npx vitest run tests/integration-agent.test.ts
 */

const apiKey = process.env.UNIX_TEST_API_KEY;
const baseUrl = process.env.UNIX_TEST_BASE_URL ?? "https://api.openai.com/v1";
const model = process.env.UNIX_TEST_MODEL ?? "gpt-4o-mini";

function pngChunk(type: string, data: Buffer): Buffer {
  const typeBytes = Buffer.from(type);
  const payload = Buffer.concat([typeBytes, data]);
  let crc = 0xffffffff;
  for (const byte of payload) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  const chunk = Buffer.alloc(12 + data.length);
  chunk.writeUInt32BE(data.length, 0);
  payload.copy(chunk, 4);
  chunk.writeUInt32BE((crc ^ 0xffffffff) >>> 0, 8 + data.length);
  return chunk;
}

function redCirclePngBase64(): string {
  const width = 256;
  const height = 256;
  const pixels = Buffer.alloc(height * (1 + width * 4));
  const center = width / 2;
  const radius = 82;
  for (let y = 0; y < height; y++) {
    const row = y * (1 + width * 4);
    for (let x = 0; x < width; x++) {
      const pixel = row + 1 + x * 4;
      const inCircle = (x - center) ** 2 + (y - center) ** 2 <= radius ** 2;
      pixels[pixel] = 255;
      pixels[pixel + 1] = inCircle ? 0 : 255;
      pixels[pixel + 2] = inCircle ? 0 : 255;
      pixels[pixel + 3] = 255;
    }
  }

  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", header),
    pngChunk("IDAT", deflateSync(pixels)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]).toString("base64");
}

describe.skipIf(!apiKey)("live provider", () => {
  it("streams a reply through pi's agent loop", async () => {
    const deltas: string[] = [];
    let full = "";

    const reply = await runAgentTurn(
      {
        agent: getAgent("humanize"),
        skills: {},
        workspace: process.cwd(),
        onDelta: (t) => deltas.push(t),
        onDone: (t) => (full = t),
        onError: () => {},
      },
      "只回复两个字：收到",
      [],
      apiKey,
      {
        id: "test",
        presetId: "custom",
        name: "Test",
        apiFormat: "openai_chat",
        auth: "bearer",
        model,
        baseUrl,
        credentialKey: "channel:test",
      },
    );

    expect(reply.length).toBeGreaterThan(0);
    expect(deltas.length).toBeGreaterThan(0);
    expect(deltas.join("")).toBe(reply);
    expect(full).toBe(reply);
  }, 60_000);

  it("replays prior assistant messages through pi's agent loop", async () => {
    const reply = await runAgentTurn(
      {
        agent: getAgent("humanize"),
        skills: {},
        workspace: process.cwd(),
        onDelta: () => {},
        onDone: () => {},
        onError: () => {},
      },
      "只回复：已收到",
      [
        { role: "user", text: "请回复收到" },
        { role: "assistant", text: "收到" },
      ],
      apiKey,
      {
        id: "test",
        presetId: "custom",
        name: "Test",
        apiFormat: "openai_chat",
        auth: "bearer",
        model,
        baseUrl,
        credentialKey: "channel:test",
      },
    );

    expect(reply.length).toBeGreaterThan(0);
  }, 60_000);

  it("sends image attachments to the configured vision model", async () => {
    const attachments = await prepareAttachments([{
      name: "red-circle.png",
      mediaType: "image/png",
      data: redCirclePngBase64(),
    }]);
    expect(attachments.images).toHaveLength(1);

    const reply = await runAgentTurn(
      {
        agent: getAgent("humanize"),
        skills: {},
        workspace: process.cwd(),
        onDelta: () => {},
        onDone: () => {},
        onError: () => {},
      },
      "图像中心的大圆是什么颜色？只回答颜色。",
      [],
      apiKey,
      {
        id: "test",
        presetId: "custom",
        name: "Test",
        apiFormat: "openai_chat",
        auth: "bearer",
        model,
        visionModel: model,
        baseUrl,
        credentialKey: "channel:test",
      },
      undefined,
      "off",
      attachments.images,
    );

    expect(reply).toMatch(/红|red/i);
  }, 60_000);
});

describe("provider wiring without network", () => {
  it("fails loudly when the base url is unreachable, not silently", async () => {
    const errors: string[] = [];
    await expect(
      runAgentTurn(
        {
          agent: getAgent("humanize"),
          skills: {},
          workspace: process.cwd(),
          onDelta: () => {},
          onDone: () => {},
          onError: (m) => errors.push(m),
        },
        "hi",
        [],
        "sk-not-a-real-key",
        {
          id: "test",
          presetId: "custom",
          name: "Test",
          apiFormat: "openai_chat",
          auth: "bearer",
          model: "no-such-model",
          baseUrl: "http://127.0.0.1:9/v1",
          credentialKey: "channel:test",
        },
      ),
    ).rejects.toBeTruthy();
    expect(errors.length).toBeGreaterThan(0);
  }, 30_000);
});
