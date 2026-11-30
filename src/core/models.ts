import type { ReasoningSupport } from "./reasoningSupport";
import { checkBaseUrl } from "./urlCheck";

/**
 * Model channels.
 *
 * The first version of this file exposed four fixed slots (fast / vision / local /
 * offline) with one provider baked into each. That does not survive contact with
 * reality: people have two or three API keys, they switch between them per task,
 * and "the local one" is not a product decision this app can make for them.
 *
 * A channel is a first-class record the user creates and can reorder, delete and
 * activate. Shape follows cc-haha (NanmiCoder/cc-haha), which got this right:
 *
 *   - providers are an ordered array with one active id, not a fixed set;
 *   - a preset fills in the URL, protocol and default models, and every field
 *     stays editable afterwards;
 *   - image generation hangs off the channel rather than being its own entity,
 *     because one key almost always serves both and a second entity would mean
 *     typing the same secret twice;
 *   - a retired preset stays in the bundle so an existing channel still resolves,
 *     but is dropped from the "add channel" list.
 */

/**
 * Wire protocols, not vendors.
 *
 * A vendor is a preset that fills in these fields; what the request looks like is
 * one of these three. Adding a vendor must not add a branch to the chat layer.
 */
export type ApiFormat = "openai_chat" | "openai_responses" | "anthropic" | "gemini";
export type PiApiId =
  | "openai-completions"
  | "openai-responses"
  | "anthropic-messages"
  | "google-generative-ai";

export const API_FORMATS: readonly { id: ApiFormat; label: string; hint: string }[] = [
  { id: "openai_chat", label: "OpenAI Completions", hint: "兼容接口与大多数第三方中转" },
  { id: "openai_responses", label: "OpenAI Responses", hint: "OpenAI Responses API 及兼容端点" },
  { id: "anthropic", label: "Anthropic Messages", hint: "Claude Messages API 及兼容端点" },
  { id: "gemini", label: "Google Generative AI", hint: "Gemini 原生生成接口" },
];

/** Convert the persisted UI format to the Pi wire API identifier. */
export function piApiForFormat(format: ApiFormat): PiApiId {
  switch (format) {
    case "openai_chat":
      return "openai-completions";
    case "openai_responses":
      return "openai-responses";
    case "anthropic":
      return "anthropic-messages";
    case "gemini":
      return "google-generative-ai";
  }
}

/**
 * How the key goes on the wire.
 *
 * The odd ones are real gateways, not paranoia: `both_with_empty_key` is how
 * Ollama and LM Studio want a token present but unused, and `query_param` is how
 * Google takes a key.
 */
export type AuthStrategy =
  | "bearer"
  | "x_api_key"
  | "both_with_empty_key"
  | "query_param";

export const AUTH_STRATEGIES: readonly { id: AuthStrategy; label: string }[] = [
  { id: "bearer", label: "Authorization: Bearer" },
  { id: "x_api_key", label: "x-api-key 头" },
  { id: "both_with_empty_key", label: "两者都发，密钥留空" },
  { id: "query_param", label: "URL 参数 key=" },
];

/**
 * Image generation.
 *
 * Lives on the channel because it shares the credential: one key, one base URL, a
 * text model and an image model. Only the model name and the protocol differ.
 */
export type ImageProtocol = "openai_images" | "gemini_native";

export type ImageGeneration = {
  /**
   * An explicit switch, not "model is non-empty".
   *
   * Deciding by whether a field is filled makes the feature impossible to turn off
   * without deleting text the user may still need, and an accidental paste into the
   * model field silently enables drawing. cc-haha uses a switch for the same reason.
   */
  enabled: boolean;
  model?: string;
  protocol?: ImageProtocol;
  /** Overrides the channel base URL when images live on another endpoint. */
  baseUrl?: string;
  /** Overrides the channel key. Rare - most channels share one. */
  credentialKey?: string;
};

export type Channel = {
  id: string;
  /** Preset this was created from; drives the badge and any unset defaults. */
  presetId: string;
  /** Pi-owned provider id for native API Key/OAuth providers. */
  piProviderId?: string;
  /** What the user calls it. Never derived from the URL: two keys can share a host. */
  name: string;
  baseUrl: string;
  apiFormat: ApiFormat;
  auth: AuthStrategy;
  /** Key into the credential store. The secret itself never reaches this file. */
  credentialKey: string;
  /** Model name the agent runs on. */
  model: string;
  /** Whether this custom endpoint/model accepts Pi's selected reasoning effort. */
  reasoningSupport?: ReasoningSupport;
  /** Set when this channel can also see images. */
  visionModel?: string;
  /**
   * Model ids fetched from the endpoint, kept so the form can offer them.
   *
   * A cache, not a declaration: the endpoint is the authority. Typing a model name
   * by hand is the most common reason a working key looks broken.
   */
  knownModels?: string[];
  image?: ImageGeneration;
  /** Free text shown in the list; the reason "why do I keep this one" lives here. */
  notes?: string;
  /** A persisted channel can remain editable while being excluded from use. */
  unusableReason?: string;
};

export type ChannelConfig = {
  channels: Channel[];
  /** The channel a new agent gets when nothing more specific applies. */
  activeId: string | null;
};

/**
 * A vendor preset.
 *
 * Only the fields a user would not think to change. Everything else stays
 * editable afterwards - a preset that cannot be corrected is wrong forever.
 */
export type ChannelPreset = {
  id: string;
  name: string;
  baseUrl: string;
  apiFormat: ApiFormat;
  auth: AuthStrategy;
  /** Default model name, filled into a new channel. */
  defaultModel: string;
  /** Whether this channel needs a secret at all. A local server does not. */
  needsApiKey: boolean;
  /** Where the user gets a key; offered as a link in the form. */
  apiKeyUrl?: string;
  websiteUrl?: string;
  /** A retired preset stays resolvable but is not offered when adding. */
  deprecated?: boolean;
  /** Endpoint path for listing models, appended to baseUrl. */
  modelsPath?: string;
  /** Suggested drawing model, offered when the switch is turned on. */
  defaultImageModel?: string;
};

export const PRESETS: readonly ChannelPreset[] = [
  {
    id: "deepseek",
    name: "DeepSeek",
    baseUrl: "https://api.deepseek.com/v1",
    apiFormat: "openai_chat",
    auth: "bearer",
    defaultModel: "deepseek-chat",
    needsApiKey: true,
    apiKeyUrl: "https://platform.deepseek.com/api_keys",
    websiteUrl: "https://platform.deepseek.com",
    modelsPath: "/models",
  },
  {
    id: "dashscope",
    name: "通义千问（DashScope）",
    baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    apiFormat: "openai_chat",
    auth: "bearer",
    defaultModel: "qwen-plus",
    needsApiKey: true,
    apiKeyUrl: "https://bailian.console.aliyun.com/?apiKey=1",
    websiteUrl: "https://bailian.console.aliyun.com",
    modelsPath: "/models",
  },
  {
    id: "moonshot",
    name: "Kimi（Moonshot）",
    baseUrl: "https://api.moonshot.cn/v1",
    apiFormat: "openai_chat",
    auth: "bearer",
    defaultModel: "moonshot-v1-8k",
    needsApiKey: true,
    apiKeyUrl: "https://platform.moonshot.cn/console/api-keys",
    websiteUrl: "https://platform.moonshot.cn",
    modelsPath: "/models",
  },
  {
    id: "zhipu",
    name: "智谱 GLM",
    baseUrl: "https://open.bigmodel.cn/api/paas/v4",
    apiFormat: "openai_chat",
    auth: "bearer",
    defaultModel: "glm-4-flash",
    needsApiKey: true,
    apiKeyUrl: "https://open.bigmodel.cn/usercenter/apikeys",
    websiteUrl: "https://open.bigmodel.cn",
  },
  {
    id: "openai",
    name: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    apiFormat: "openai_chat",
    auth: "bearer",
    defaultModel: "gpt-4o-mini",
    needsApiKey: true,
    apiKeyUrl: "https://platform.openai.com/api-keys",
    websiteUrl: "https://platform.openai.com",
    modelsPath: "/models",
  },
  {
    id: "anthropic",
    name: "Anthropic（Claude）",
    baseUrl: "https://api.anthropic.com/v1",
    apiFormat: "anthropic",
    auth: "x_api_key",
    defaultModel: "claude-sonnet-4-5",
    needsApiKey: true,
    apiKeyUrl: "https://console.anthropic.com/settings/keys",
    websiteUrl: "https://console.anthropic.com",
    modelsPath: "/models",
  },
  {
    id: "gemini",
    name: "Google Gemini",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
    apiFormat: "gemini",
    auth: "query_param",
    defaultModel: "gemini-2.5-flash",
    needsApiKey: true,
    apiKeyUrl: "https://aistudio.google.com/apikey",
    websiteUrl: "https://aistudio.google.com",
    modelsPath: "/models",
  },
  {
    id: "ollama",
    name: "Ollama（本地）",
    baseUrl: "http://127.0.0.1:11434",
    apiFormat: "anthropic",
    auth: "both_with_empty_key",
    defaultModel: "qwen2.5:7b",
    // A local server has no secret. Asking for one is the fastest way to make a
    // user think this cannot work.
    needsApiKey: false,
    websiteUrl: "https://ollama.com",
    modelsPath: "/v1/models",
  },
  {
    id: "lmstudio",
    name: "LM Studio（本地）",
    baseUrl: "http://127.0.0.1:1234",
    apiFormat: "anthropic",
    auth: "both_with_empty_key",
    defaultModel: "",
    needsApiKey: false,
    websiteUrl: "https://lmstudio.ai",
    modelsPath: "/v1/models",
  },
  {
    id: "custom",
    name: "自定义",
    baseUrl: "",
    apiFormat: "openai_chat",
    auth: "bearer",
    defaultModel: "",
    needsApiKey: true,
    modelsPath: "/models",
  },
];

export function getPreset(id: string): ChannelPreset | null {
  return PRESETS.find((p) => p.id === id) ?? null;
}

/** Presets offered when adding. Retired ones still resolve existing channels. */
export function selectablePresets(): ChannelPreset[] {
  return PRESETS.filter((p) => !p.deprecated);
}

export function isApiFormat(value: unknown): value is ApiFormat {
  return (
    value === "openai_chat" ||
    value === "openai_responses" ||
    value === "anthropic" ||
    value === "gemini"
  );
}

export function isAuthStrategy(value: unknown): value is AuthStrategy {
  return (
    value === "bearer" ||
    value === "x_api_key" ||
    value === "both_with_empty_key" ||
    value === "query_param"
  );
}

/** Keys are per channel, so two accounts on one host stay separate. */
export function channelCredentialKey(id: string): string {
  return `channel:${id}`;
}

/**
 * A blank channel built from a preset.
 *
 * The id is passed in rather than generated here so the caller owns uniqueness -
 * this module never reads the clock or a counter.
 */
export function newChannel(preset: ChannelPreset, id: string): Channel {
  return {
    id,
    presetId: preset.id,
    name: preset.name,
    baseUrl: preset.baseUrl,
    apiFormat: preset.apiFormat,
    auth: preset.auth,
    credentialKey: channelCredentialKey(id),
    model: preset.defaultModel,
  };
}

export function newPiChannel(
  provider: { id: string; name: string; baseUrl?: string; models?: readonly { id: string }[] },
  id: string,
): Channel {
  const credentialSlug = provider.id.toLowerCase().replace(/[^a-z0-9_-]/g, "_");
  return {
    id,
    presetId: "pi_builtin",
    piProviderId: provider.id,
    name: provider.name,
    baseUrl: provider.baseUrl ?? "",
    apiFormat: "openai_chat",
    auth: "bearer",
    credentialKey: `pi_provider_${credentialSlug}`,
    model: provider.models?.[0]?.id ?? "",
    ...(provider.models ? { knownModels: provider.models.map((model) => model.id) } : {}),
  };
}

/**
 * Drop an incomplete image config instead of storing half of one.
 *
 * A channel with `image: { protocol: "openai_images" }` and no model looks
 * configured and then fails at generation time with no explanation.
 */
export function normalizeImage(value: ImageGeneration | undefined): ImageGeneration | undefined {
  if (!value?.enabled) return undefined;
  const model = value.model?.trim();
  // Enabled with no model cannot draw anything, so it is dropped rather than kept
  // as a switch that does nothing.
  if (!model) return undefined;
  const baseUrl = value.baseUrl?.trim();
  const credentialKey = value.credentialKey?.trim();
  return {
    enabled: true,
    model,
    protocol: value.protocol ?? "openai_images",
    ...(baseUrl ? { baseUrl } : {}),
    ...(credentialKey ? { credentialKey } : {}),
  };
}

export function emptyChannelConfig(): ChannelConfig {
  return { channels: [], activeId: null };
}

export function findChannel(config: ChannelConfig, id: string | null): Channel | null {
  if (!id) return null;
  const channel = config.channels.find((c) => c.id === id);
  if (!channel) return null;
  const checked = checkBaseUrl(channel.baseUrl);
  return !checked.ok && checked.kind === "insecure" ? null : channel;
}

/**
 * The channel an agent resolves to.
 *
 * `preferred` is the channel set on that agent. Falling back to the active channel
 * keeps a half-configured agent usable instead of dead: the user set a global
 * default, and an agent that has not been specialised should honour it.
 */
export function resolveChannel(
  config: ChannelConfig,
  preferred: string | null | undefined,
  sessionPreferred?: string | null,
): Channel | null {
  return (
    findChannel(config, sessionPreferred ?? null) ??
    findChannel(config, preferred ?? null) ??
    findChannel(config, config.activeId)
  );
}

/**
 * The model that answers when images are attached.
 *
 * The settings field is labelled "留空则与主模型相同", so an empty value means the
 * channel's own model — not "this channel cannot see". Reading it as "no vision"
 * is what made a vision-capable model report that it could not read a screenshot
 * until the same name was typed into both boxes.
 *
 * The field still earns its place: some endpoints answer text with one model and
 * images with another.
 */
export function visionModelOf(channel: Pick<Channel, "model" | "visionModel">): string {
  const explicit = (channel.visionModel ?? "").trim();
  return explicit || channel.model.trim();
}

// Credential storage deliberately does NOT re-export here. This module is imported
// by the renderer, and ./credentials pulls in node:fs - re-exporting it would drag
// the whole filesystem layer into the browser bundle. Callers import
// ./credentials directly.
