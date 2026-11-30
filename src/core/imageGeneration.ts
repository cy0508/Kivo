import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { Channel, ImageProtocol } from "./models";
import { resolveWithinRoots } from "./paths";

const MAX_INPUT_BYTES = 12 * 1024 * 1024;
const MAX_OUTPUT_BYTES = 18 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);

export type ImageReference = { name: string; mediaType: string; data: string };
export type ImageGenerationResult = { path: string; mediaType: string; dataUrl: string };

export async function generateImage(
  input: {
    channel: Channel;
    prompt: string;
    /** Workspace root for workspace-scoped agents. */
    workspace: string;
    /** App-owned output directory, used when the agent has no workspace. */
    outputDir?: string;
    apiKey?: string;
    reference?: ImageReference;
  },
  fetchImpl: typeof fetch = fetch,
): Promise<ImageGenerationResult> {
  const imageConfig = input.channel.image;
  const prompt = input.prompt.trim();
  if (!imageConfig?.enabled || !imageConfig.model) throw new Error("此模型渠道尚未启用图片生成");
  if (!prompt || prompt.length > 4000) throw new Error("图片描述不能为空，且不能超过 4000 个字符");
  if (!input.apiKey) throw new Error("图片 API Key 未配置");

  const reference = input.reference ? decodeReference(input.reference) : null;
  const baseUrl = imageConfig.baseUrl?.trim() || input.channel.baseUrl;
  const media = imageConfig.protocol === "gemini_native"
    ? await requestGemini({ baseUrl, model: imageConfig.model, prompt, apiKey: input.apiKey, reference }, fetchImpl)
    : await requestOpenAiImages({ baseUrl, model: imageConfig.model, prompt, apiKey: input.apiKey, reference }, fetchImpl);

  const extension = media.mediaType === "image/jpeg" ? "jpg" : media.mediaType.slice("image/".length);
  const fileName = `image-${Date.now()}-${randomUUID()}.${extension}`;

  if (input.outputDir) {
    // Workspace-free agents still need a real file the renderer can download.
    const output = path.resolve(input.outputDir);
    fs.mkdirSync(output, { recursive: true });
    fs.writeFileSync(path.join(output, fileName), media.bytes, { flag: "wx" });
    return {
      path: fileName,
      mediaType: media.mediaType,
      dataUrl: `data:${media.mediaType};base64,${media.bytes.toString("base64")}`,
    };
  }

  const workspace = path.resolve(input.workspace);
  let workspaceStat: fs.Stats;
  try {
    workspaceStat = fs.statSync(workspace);
  } catch {
    throw new Error("工作区目录不存在或不可访问");
  }
  if (!workspaceStat.isDirectory()) throw new Error("工作区路径不是目录");

  const relative = path.join("generated-images", fileName);
  const initial = resolveWithinRoots(relative, [workspace]);
  if (!initial.ok) throw new Error("生成图片路径超出了工作区范围");
  fs.mkdirSync(path.dirname(initial.path), { recursive: true });
  const checked = resolveWithinRoots(relative, [workspace]);
  if (!checked.ok) throw new Error("生成图片路径超出了工作区范围");
  fs.writeFileSync(checked.path, media.bytes, { flag: "wx" });

  return {
    path: relative.split(path.sep).join("/"),
    mediaType: media.mediaType,
    dataUrl: `data:${media.mediaType};base64,${media.bytes.toString("base64")}`,
  };
}

function decodeReference(reference: ImageReference): { mediaType: string; bytes: Buffer } {
  const mediaType = reference.mediaType.toLowerCase();
  if (!ALLOWED_IMAGE_TYPES.has(mediaType)) throw new Error("参考图仅支持 PNG、JPEG 或 WebP 格式");
  const raw = reference.data.replace(/^data:[^;,]+;base64,/i, "");
  if (!raw || raw.length > Math.ceil(MAX_INPUT_BYTES * 4 / 3) + 8 || !/^[A-Za-z0-9+/]*={0,2}$/.test(raw)) {
    throw new Error("参考图数据无效或超过 12 MB");
  }
  const bytes = Buffer.from(raw, "base64");
  if (!bytes.length || bytes.length > MAX_INPUT_BYTES) throw new Error("参考图数据无效或超过 12 MB");
  assertImageSignature(bytes, mediaType);
  return { mediaType, bytes };
}

function endpoint(baseUrl: string, suffix: string): URL {
  let base: URL;
  try {
    base = new URL(baseUrl);
  } catch {
    throw new Error("图片 API 地址无效");
  }
  if ((base.protocol !== "https:" && base.protocol !== "http:") || base.username || base.password) {
    throw new Error("图片 API 地址必须是有效的 HTTP(S) 地址");
  }
  const pathname = base.pathname.replace(/\/+$/, "");
  base.pathname = pathname.endsWith(suffix) ? pathname : `${pathname}${suffix}`;
  return base;
}

async function postJson(url: URL, body: unknown, fetchImpl: typeof fetch, apiKey?: string): Promise<any> {
  const response = await requestWithTimeout(fetchImpl, url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}),
    },
    body: JSON.stringify(body),
  });
  return readResponse(response);
}

async function requestOpenAiImages(input: {
  baseUrl: string;
  model: string;
  prompt: string;
  apiKey: string;
  reference: { mediaType: string; bytes: Buffer } | null;
}, fetchImpl: typeof fetch) {
  const url = endpoint(input.baseUrl, input.reference ? "/images/edits" : "/images/generations");
  const reference = input.reference;
  if (reference) {
    if (/^dall-e-3$/i.test(input.model)) {
      throw new Error("DALL-E 3 不支持参考图编辑，请改用 DALL-E 2 或 GPT Image 模型");
    }
    const body = new FormData();
    body.set("model", input.model);
    body.set("prompt", input.prompt);
    body.set("n", "1");
    body.set("image", new Blob([new Uint8Array(reference.bytes)], { type: reference.mediaType }), "reference-image");
    const result = await requestWithTimeout(fetchImpl, url, {
      method: "POST",
      headers: { authorization: `Bearer ${input.apiKey}` },
      body,
    }).then(readResponse);
    return decodeGeneratedImage(result?.data?.[0]?.b64_json, result?.data?.[0]?.mime_type);
  }

  // DALL-E endpoints support b64_json; newer GPT Image endpoints always return it
  // and reject the legacy response_format field.
  const payload: Record<string, unknown> = { model: input.model, prompt: input.prompt, n: 1 };
  if (/^dall-e(?:-|$)/i.test(input.model)) payload.response_format = "b64_json";
  const result = await postJson(url, payload, fetchImpl, input.apiKey);
  return decodeGeneratedImage(result?.data?.[0]?.b64_json, result?.data?.[0]?.mime_type);
}

async function requestGemini(input: {
  baseUrl: string;
  model: string;
  prompt: string;
  apiKey: string;
  reference: { mediaType: string; bytes: Buffer } | null;
}, fetchImpl: typeof fetch) {
  const url = endpoint(input.baseUrl, `/models/${encodeURIComponent(input.model)}:generateContent`);
  url.searchParams.set("key", input.apiKey);
  const parts: Record<string, unknown>[] = [{ text: input.prompt }];
  if (input.reference) {
    parts.push({ inlineData: { mimeType: input.reference.mediaType, data: input.reference.bytes.toString("base64") } });
  }
  const result = await postJson(url, {
    contents: [{ parts }],
    generationConfig: { responseModalities: ["TEXT", "IMAGE"] },
  }, fetchImpl);
  const part = result?.candidates?.flatMap((candidate: any) => candidate?.content?.parts ?? [])
    .find((item: any) => typeof item?.inlineData?.data === "string");
  return decodeGeneratedImage(part?.inlineData?.data, part?.inlineData?.mimeType);
}

async function requestWithTimeout(fetchImpl: typeof fetch, url: URL, init: RequestInit): Promise<Response> {
  try {
    const response = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(120_000) });
    const length = Number(response.headers.get("content-length"));
    if (Number.isFinite(length) && length > MAX_OUTPUT_BYTES * 2) throw new Error("图片 API 返回内容超过 18 MB 限制");
    return response;
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw new Error("图片生成超时，请稍后重试");
    throw error;
  }
}

async function readResponse(response: Response): Promise<any> {
  const text = await readTextLimited(response, MAX_OUTPUT_BYTES * 2);
  let payload: any;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    throw new Error("图片 API 返回了无法识别的数据");
  }
  if (!response.ok) {
    const message = String(payload?.error?.message ?? payload?.message ?? `HTTP ${response.status}`).slice(0, 500);
    throw new Error(`图片生成失败：${message}${imageFailureHint(response.status, message)}`);
  }
  return payload;
}

/**
 * What to do when the provider says the images endpoint does not exist.
 *
 * A chat endpoint is not an image endpoint. Pointing image generation at, say,
 * `api.deepseek.com` gets back "Images API is not supported for this platform",
 * which is accurate and useless: the setting looks configured, the model keeps
 * retrying, and nothing says the fix is a different address.
 */
function imageFailureHint(status: number, message: string): string {
  const missingEndpoint = status === 404
    || /not supported|unsupported|no such|not found|unknown (?:url|endpoint|api)/i.test(message);
  if (!missingEndpoint) return "";
  return "\n这个地址没有图片生成接口——对话接口和图片接口通常不是同一个。"
    + "请到「设置 → 模型 → 该渠道」单独填写「生图地址」和「生图模型」"
    + "（例如 OpenAI 的 gpt-image-1，或提供 /images/generations 的中转服务），图片密钥也可以单独填。";
}

function decodeGeneratedImage(data: unknown, declaredType?: unknown): { bytes: Buffer; mediaType: string } {
  if (typeof data !== "string" || !data || !/^[A-Za-z0-9+/]*={0,2}$/.test(data)) {
    throw new Error("图片 API 没有返回可用的 Base64 图片，请确认该模型支持 b64_json / inlineData 输出");
  }
  const bytes = Buffer.from(data, "base64");
  if (!bytes.length || bytes.length > MAX_OUTPUT_BYTES) throw new Error("图片 API 返回内容无效或超过 18 MB");
  const mediaType = typeof declaredType === "string" && ALLOWED_IMAGE_TYPES.has(declaredType.toLowerCase())
    ? declaredType.toLowerCase()
    : "image/png";
  assertImageSignature(bytes, mediaType);
  return { bytes, mediaType };
}

async function readTextLimited(response: Response, maxBytes: number): Promise<string> {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let result = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) return result + decoder.decode();
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel().catch(() => {});
      throw new Error("图片 API 返回内容超过大小限制");
    }
    result += decoder.decode(value, { stream: true });
  }
}

function assertImageSignature(bytes: Buffer, mediaType: string): void {
  const isPng = bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const isJpeg = bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const isWebp = bytes.length >= 12 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
  if (
    (mediaType === "image/png" && !isPng) ||
    (mediaType === "image/jpeg" && !isJpeg) ||
    (mediaType === "image/webp" && !isWebp)
  ) throw new Error("图片 API 返回的数据与图片格式不匹配");
}
