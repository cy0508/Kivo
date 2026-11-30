import { randomUUID } from "node:crypto";
import type { CredentialStore as SecretStore } from "./credentials";
import type {
  Api,
  AuthEvent,
  AuthInteraction,
  AuthPrompt,
  AuthType,
  Credential,
  CredentialInfo,
  CredentialStore,
  Model,
  MutableModels,
  Provider,
} from "@earendil-works/pi-ai";

const KEY_PREFIX = "pi_provider_";
const MAX_FLOW_AGE_MS = 10 * 60_000;

export function piCredentialStorageKey(providerId: string): string {
  const normalized = providerId.toLowerCase().replace(/[^a-z0-9_-]/g, "_");
  if (!normalized) throw new Error("Pi Provider ID 无效");
  return `${KEY_PREFIX}${normalized}`;
}

function parseCredential(value: string | undefined): Credential | undefined {
  if (!value) return undefined;
  try {
    const parsed = JSON.parse(value) as Record<string, unknown>;
    if (parsed.type === "api_key") {
      return {
        type: "api_key",
        ...(typeof parsed.key === "string" ? { key: parsed.key } : {}),
        ...(isRecord(parsed.env) ? { env: parsed.env } : {}),
      };
    }
    if (
      parsed.type === "oauth" &&
      typeof parsed.access === "string" &&
      typeof parsed.refresh === "string" &&
      typeof parsed.expires === "number"
    ) {
      return parsed as unknown as Credential;
    }
  } catch {
    // Environment-provided API keys are plain strings; older or malformed JSON
    // must not make the otherwise valid provider key unusable.
    return { type: "api_key", key: value };
  }
  return undefined;
}

function isRecord(value: unknown): value is Record<string, string> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Adapt the encrypted app store to pi-ai's typed credential contract. */
export function createPiCredentialStore(
  backing: SecretStore,
  providerIds: () => readonly string[],
): CredentialStore {
  const chains = new Map<string, Promise<unknown>>();
  const keyFor = piCredentialStorageKey;

  const read = async (providerId: string): Promise<Credential | undefined> =>
    parseCredential(backing.get(keyFor(providerId)));

  return {
    read,
    async list(): Promise<readonly CredentialInfo[]> {
      const records = await Promise.all(
        providerIds().map(async (providerId) => {
          const credential = await read(providerId);
          return credential ? { providerId, type: credential.type } : null;
        }),
      );
      return records.filter((record): record is CredentialInfo => record !== null);
    },
    modify(providerId, fn, options) {
      const previous = chains.get(providerId) ?? Promise.resolve();
      const next = previous.catch(() => {}).then(async () => {
        options?.signal?.throwIfAborted();
        const current = await read(providerId);
        const updated = await fn(current);
        options?.signal?.throwIfAborted();
        if (updated !== undefined) backing.set(keyFor(providerId), JSON.stringify(updated));
        return updated ?? current;
      });
      const tail = next.catch(() => {});
      chains.set(providerId, tail);
      void tail.then(() => {
        if (chains.get(providerId) === tail) chains.delete(providerId);
      });
      return next;
    },
    async delete(providerId, options): Promise<void> {
      const previous = chains.get(providerId) ?? Promise.resolve();
      const next = previous.catch(() => {}).then(() => {
        options?.signal?.throwIfAborted();
        backing.delete(keyFor(providerId));
      });
      const tail = next.catch(() => {});
      chains.set(providerId, tail);
      void tail.then(() => {
        if (chains.get(providerId) === tail) chains.delete(providerId);
      });
      await next;
    },
  };
}

type SerializablePrompt = AuthPrompt extends infer Prompt
  ? Prompt extends { signal?: AbortSignal }
    ? Omit<Prompt, "signal">
    : Prompt
  : never;
export type AuthFlowEvent =
  | { id: number; kind: "prompt"; prompt: SerializablePrompt }
  | { id: number; kind: "notify"; event: AuthEvent };
export type AuthFlowSnapshot = {
  events: AuthFlowEvent[];
  cursor: number;
  status: "running" | "complete" | "failed" | "cancelled";
  error?: string;
};

type PendingPrompt = {
  id: number;
  prompt: SerializablePrompt;
  resolve: (value: string) => void;
  reject: (error: Error) => void;
};

type AuthFlow = {
  controller: AbortController;
  events: AuthFlowEvent[];
  pending?: PendingPrompt;
  status: AuthFlowSnapshot["status"];
  error?: string;
  expiresAt: number;
};

export class AuthFlowManager {
  private readonly flows = new Map<string, AuthFlow>();

  constructor(
    private readonly login: (
      providerId: string,
      type: AuthType,
      interaction: AuthInteraction,
    ) => Promise<unknown>,
  ) {}

  start(providerId: string, type: AuthType): string {
    this.prune();
    const id = randomUUID();
    const flow: AuthFlow = {
      controller: new AbortController(),
      events: [],
      status: "running",
      expiresAt: Date.now() + MAX_FLOW_AGE_MS,
    };
    this.flows.set(id, flow);

    void this.login(providerId, type, {
      signal: flow.controller.signal,
      prompt: (prompt) => this.requestPrompt(flow, prompt),
      notify: (event) => {
        if (!flow.controller.signal.aborted) {
          flow.events.push({ id: flow.events.length, kind: "notify", event });
          flow.expiresAt = Date.now() + MAX_FLOW_AGE_MS;
        }
      },
    }).then(() => {
      flow.status = flow.controller.signal.aborted ? "cancelled" : "complete";
      flow.pending = undefined;
      flow.expiresAt = Date.now() + MAX_FLOW_AGE_MS;
    }).catch((error: unknown) => {
      flow.pending = undefined;
      if (flow.controller.signal.aborted) {
        flow.status = "cancelled";
      } else {
        flow.status = "failed";
        flow.error = error instanceof Error ? error.message.slice(0, 500) : String(error).slice(0, 500);
      }
      flow.expiresAt = Date.now() + MAX_FLOW_AGE_MS;
    });

    return id;
  }

  read(id: string, cursor: number): AuthFlowSnapshot {
    const flow = this.getFlow(id);
    const safeCursor = Number.isInteger(cursor) ? Math.max(0, Math.min(cursor, flow.events.length)) : 0;
    return {
      events: flow.events.slice(safeCursor),
      cursor: flow.events.length,
      status: flow.status,
      ...(flow.error ? { error: flow.error } : {}),
    };
  }

  answer(id: string, promptId: number, value: string): boolean {
    const flow = this.getFlow(id);
    const pending = flow.pending;
    if (
      flow.status !== "running" ||
      !pending ||
      pending.id !== promptId ||
      typeof value !== "string" ||
      value.length > 8192
    ) {
      return false;
    }
    if (pending.prompt.type === "select" && !pending.prompt.options.some((option) => option.id === value)) {
      return false;
    }
    flow.pending = undefined;
    pending.resolve(value);
    return true;
  }

  cancel(id: string): void {
    const flow = this.getFlow(id);
    if (flow.status !== "running") return;
    flow.controller.abort();
    flow.pending?.reject(new Error("用户取消了登录"));
    flow.pending = undefined;
    flow.status = "cancelled";
  }

  private requestPrompt(flow: AuthFlow, input: AuthPrompt): Promise<string> {
    if (flow.controller.signal.aborted) return Promise.reject(new Error("登录已取消"));
    if (flow.pending) return Promise.reject(new Error("认证服务同时请求了多个输入"));
    const { signal: _signal, ...prompt } = input;
    return new Promise((resolve, reject) => {
      const id = flow.events.length;
      flow.pending = { id, prompt, resolve, reject };
      flow.events.push({ id, kind: "prompt", prompt });
      flow.expiresAt = Date.now() + MAX_FLOW_AGE_MS;
    });
  }

  private getFlow(id: string): AuthFlow {
    const flow = this.flows.get(id);
    if (!flow || flow.expiresAt < Date.now()) {
      this.flows.delete(id);
      throw new Error("登录流程不存在或已过期");
    }
    return flow;
  }

  private prune(): void {
    const now = Date.now();
    for (const [id, flow] of this.flows) {
      if (flow.expiresAt < now) this.flows.delete(id);
    }
  }
}

export type PiProviderInfo = {
  id: string;
  name: string;
  baseUrl?: string;
  apiKeyName?: string;
  oauthName?: string;
  supportsApiKey: boolean;
  supportsOAuth: boolean;
  modelCount: number;
  models: { id: string; name: string }[];
};

type PiRuntime = { models: MutableModels; providers: Map<string, Provider> };

/** Thin host-side adapter for Pi's built-in provider catalog and auth lifecycle. */
export class PiProviderService {
  private runtimePromise: Promise<PiRuntime> | null = null;
  private flowManager: AuthFlowManager | null = null;
  private credentialStore: CredentialStore | null = null;

  constructor(private readonly secrets: SecretStore) {}

  async listProviders(): Promise<PiProviderInfo[]> {
    const runtime = await this.runtime();
    return [...runtime.providers.values()].map((provider) => this.describe(provider, runtime.models));
  }

  async providerInfo(providerId: string): Promise<PiProviderInfo> {
    const runtime = await this.runtime();
    return this.describe(this.provider(runtime, providerId), runtime.models);
  }

  async authStatus(providerId: string) {
    const runtime = await this.runtime();
    const provider = this.provider(runtime, providerId);
    const check = await runtime.models.checkAuth(provider.id);
    return {
      providerId,
      configured: Boolean(check),
      type: check?.type ?? null,
      source: check?.source,
    };
  }

  async refreshModels(providerId: string): Promise<PiProviderInfo> {
    const runtime = await this.runtime();
    this.provider(runtime, providerId);
    const result = await runtime.models.refresh({ providers: [providerId], force: true });
    const error = result.errors.get(providerId);
    if (error) throw error;
    return this.describe(this.provider(runtime, providerId), runtime.models);
  }

  async chatRuntime(providerId: string, modelId: string): Promise<{
    models: MutableModels;
    model: Model<Api>;
  }> {
    const runtime = await this.runtime();
    this.provider(runtime, providerId);
    const model = runtime.models.getModel(providerId, modelId);
    if (!model) throw new Error(`Pi Provider ${providerId} 中没有模型 ${modelId}，请先刷新模型列表。`);
    return { models: runtime.models, model };
  }

  async startAuth(providerId: string, type: AuthType): Promise<string> {
    const runtime = await this.runtime();
    const provider = this.provider(runtime, providerId);
    const available = type === "oauth" ? provider.auth.oauth : provider.auth.apiKey;
    if (!available) throw new Error(`${provider.name} 不支持此认证方式`);
    this.flowManager ??= new AuthFlowManager((id, authType, interaction) =>
      runtime.models.login(id, authType, interaction),
    );
    return this.flowManager.start(providerId, type);
  }

  readAuthFlow(id: string, cursor: number): AuthFlowSnapshot {
    if (!this.flowManager) throw new Error("登录流程不存在");
    return this.flowManager.read(id, cursor);
  }

  answerAuthPrompt(id: string, promptId: number, value: string): boolean {
    if (!this.flowManager) return false;
    return this.flowManager.answer(id, promptId, value);
  }

  cancelAuth(id: string): void {
    this.flowManager?.cancel(id);
  }

  async logout(providerId: string): Promise<void> {
    const runtime = await this.runtime();
    this.provider(runtime, providerId);
    await runtime.models.logout(providerId);
  }

  private describe(provider: Provider, models: MutableModels): PiProviderInfo {
    const chatModels = models.getModels(provider.id);
    return {
      id: provider.id,
      name: provider.name,
      ...(provider.baseUrl ? { baseUrl: provider.baseUrl } : {}),
      ...(provider.auth.apiKey?.name ? { apiKeyName: provider.auth.apiKey.name } : {}),
      ...(provider.auth.oauth?.name ? { oauthName: provider.auth.oauth.name } : {}),
      supportsApiKey: Boolean(provider.auth.apiKey),
      supportsOAuth: Boolean(provider.auth.oauth),
      modelCount: chatModels.length,
      models: chatModels.map(({ id, name }) => ({ id, name })),
    };
  }

  private provider(runtime: PiRuntime, id: string): Provider {
    const provider = runtime.providers.get(id);
    if (!provider) throw new Error("未知的 Pi Provider");
    return provider;
  }

  private async runtime(): Promise<PiRuntime> {
    if (!this.runtimePromise) {
      this.runtimePromise = Promise.all([
        import("@earendil-works/pi-ai"),
        import("@earendil-works/pi-ai/providers/all"),
      ]).then(([pi, catalog]) => {
        const providers = catalog.builtinProviders();
        const providerMap = new Map(providers.map((provider) => [provider.id, provider]));
        const ids = [...providerMap.keys()];
        this.credentialStore = createPiCredentialStore(this.secrets, () => ids);
        const models = pi.createModels({ credentials: this.credentialStore });
        for (const provider of providers) models.setProvider(provider);
        return { models, providers: providerMap };
      }).catch((error) => {
        this.runtimePromise = null;
        throw error;
      });
    }
    return this.runtimePromise;
  }
}
