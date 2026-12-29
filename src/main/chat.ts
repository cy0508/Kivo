import type { AgentDef } from "../core/agents";
import { piApiForFormat, visionModelOf, type ApiFormat, type Channel } from "../core/models";
import { modelInputFor } from "../core/visionDeclaration";
import type { AuthResult } from "@earendil-works/pi-ai";
import type { PiProviderService } from "../core/piAuth";
import { buildSystemPrompt, type SkillBodies } from "../core/prompt";
import { buildTools } from "../core/agentTools";
import { DEFAULT_REASONING_LEVEL, type GeneratedArtifact, type ReasoningLevel } from "../core/sessionTypes";
import type { TokenUsage } from "../core/sessionTypes";
import { resolveReasoningSupport } from "../core/reasoningSupport";
import type { ImageContent } from "@earendil-works/pi-ai";
import { withScheduleContext } from "../core/schedule";
import type { SchedulePlan, SchedulePlanDraft } from "../core/schedule";
import { DEFAULT_CONTEXT_WINDOW } from "../core/contextUsage";
import { createFigureImageGenerator } from "../core/figureImageTool";
import { compactDiff, diffLines, diffStats, type DiffLine } from "../core/textDiff";
import { buildCompactPrompt, extractSummary, renderTranscript } from "../core/compact";

/**
 * Chat runtime.
 *
 * pi-ai and pi-agent-core are ESM-only while the Electron main bundle is CJS,
 * so both are loaded with a dynamic import at call time rather than a static
 * import at module load. That keeps the bundle loadable and defers the ~2 MB of
 * provider code until the user actually sends a message.
 *
 * The offline provider is a real provider registration, not a mock bolted onto
 * the UI: it answers from a script so the whole loop — prompt assembly, tool
 * dispatch, streaming, persistence — runs with no network and no API key.
 */

export type ChatDeps = {
  agent: AgentDef;
  skills: SkillBodies;
  workspace: string;
  artifactDir?: string;
  getArtifacts?: () => readonly GeneratedArtifact[];
  onDelta: (text: string) => void;
  onDone: (full: string, result?: { thinking?: string; usage?: TokenUsage }) => void;
  onError: (message: string) => void;
  onThinkingDelta?: (text: string) => void;
  onUsage?: (usage: TokenUsage) => void;
  onCompatibilityNotice?: (message: string) => void;
  sessionId?: string;
  onToolCall?: (call: {
    id: string;
    name: string;
    target?: string;
    status: "running" | "ok" | "error";
    output?: string;
    artifact?: GeneratedArtifact;
    durationMs?: number;
    /** Present for `edit`: what changed, so the student can see it without opening the file. */
    diff?: { lines: DiffLine[]; added: number; removed: number };
  }) => void;
  /**
   * Cancels the turn. The UI needs this: a model that starts writing an essay the
   * user no longer wants is still costing tokens, and closing the window is not a
   * cancellation.
   */
  signal?: AbortSignal;
  /**
   * Where deletions go so they can be undone. Passed through to the tool context;
   * omitting it makes delete permanent, which is only right for tests.
   */
  trashDir?: string;
  schedulePlan?: SchedulePlan;
  saveSchedule?: (draft: SchedulePlanDraft) => Promise<SchedulePlan>;
  imageApiKey?: string;
};

const REASONING_REJECTION_TTL_MS = 30 * 60 * 1000;
const reasoningRejections = new Map<string, number>();

function reasoningCacheKey(spec: Channel, modelId: string): string {
  // Two channels can intentionally share an endpoint/model while using
  // different gateway accounts or compatibility settings. A rejection learned
  // from one must not silently disable reasoning for the other.
  return `${spec.id}:${spec.apiFormat}:${spec.baseUrl.trim().replace(/\/+$/, "").toLowerCase()}:${modelId}`;
}

function isReasoningParameterRejection(message: unknown): boolean {
  if (typeof message !== "string") return false;
  return /\b(?:400|422)\b/.test(message)
    && /(?:reasoning[_ -]?effort|thinking[_ -]?(?:level|budget)|enable_thinking)/i.test(message)
    && /(?:unsupported|not support|unknown|unrecognized|invalid|not allowed|extra fields)/i.test(message);
}

function isPromptCacheParameterRejection(message: unknown): boolean {
  if (typeof message !== "string") return false;
  return /\b(?:400|422)\b/.test(message)
    && /(?:prompt[_ -]?cache|cache[_ -]?(?:control|retention)|session[_ -]?(?:affinity|id)|x[-_]?session[-_]?affinity|x[-_]?client[-_]?request[-_]?id)/i.test(message)
    && /(?:unsupported|not support|unknown|unrecognized|invalid|not allowed|extra fields|unexpected)/i.test(message);
}

function hasVisibleStreamOutput(event: any): boolean {
  return event?.type === "text_delta" || event?.type === "thinking_delta"
    || event?.type === "toolcall_start" || event?.type === "toolcall_delta" || event?.type === "toolcall_end";
}

function streamErrorEvent(model: any, message: string) {
  return {
    type: "error",
    reason: "error",
    error: {
      role: "assistant",
      content: [],
      api: model.api,
      provider: model.provider,
      model: model.id,
      usage: {
        input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0,
        cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
      },
      stopReason: "error",
      errorMessage: message,
      timestamp: Date.now(),
    },
  };
}

/**
 * Pi normalizes provider usage to this shape, but custom gateways can still
 * omit or corrupt individual counters. Keep only a complete, finite report so
 * the transcript never stores NaN and a valid all-zero report is not mistaken
 * for a missing usage block.
 */
function normalizeReportedUsage(value: unknown): TokenUsage | null {
  if (typeof value !== "object" || value === null) return null;
  const usage = value as Record<string, unknown>;
  const keys = ["input", "output", "cacheRead", "cacheWrite", "totalTokens"] as const;
  if (!keys.every((key) => typeof usage[key] === "number"
    && Number.isFinite(usage[key])
    && (usage[key] as number) >= 0)) {
    return null;
  }
  if (usage.reasoning !== undefined
    && (typeof usage.reasoning !== "number"
      || !Number.isFinite(usage.reasoning)
      || usage.reasoning < 0)) {
    return null;
  }
  return {
    input: usage.input as number,
    output: usage.output as number,
    cacheRead: usage.cacheRead as number,
    cacheWrite: usage.cacheWrite as number,
    totalTokens: usage.totalTokens as number,
    ...(usage.reasoning !== undefined ? { reasoning: usage.reasoning as number } : {}),
  };
}

function streamWithReasoningFallback(
  createStream: (model: any) => any,
  model: any,
  createAssistantMessageEventStream: () => any,
  onNotice: (message: string) => void,
  onFallback: () => void,
): any {
  const output = createAssistantMessageEventStream();
  void (async () => {
    const buffered: any[] = [];
    let visible = false;
    let completed = false;
    const firstAttempt = createStream(model);
    for await (const event of firstAttempt) {
      if (!visible && event.type === "error" && isReasoningParameterRejection(event.error?.errorMessage)) {
        onFallback();
        onNotice("中转站不支持当前推理参数，已自动关闭该参数并重试；可在模型设置中调整推理能力。");
        const fallbackModel = {
          ...model,
          reasoning: false,
          compat: { ...model.compat, supportsReasoningEffort: false },
        };
        for await (const fallbackEvent of createStream(fallbackModel)) {
          if (fallbackEvent.type === "done" || fallbackEvent.type === "error") completed = true;
          output.push(fallbackEvent);
        }
        if (!completed) output.push(streamErrorEvent(model, "中转站重试后提前结束，没有返回完整结果。"));
        return;
      }
      if (!visible && hasVisibleStreamOutput(event)) {
        visible = true;
        for (const pending of buffered.splice(0)) output.push(pending);
      }
      if (event.type === "done" || event.type === "error") completed = true;
      if (visible) output.push(event);
      else buffered.push(event);
    }
    for (const pending of buffered) output.push(pending);
    if (!completed) output.push(streamErrorEvent(model, "中转站提前结束，没有返回完整结果。"));
    else output.end();
  })().catch((error) => {
    const message = error instanceof Error ? error.message : String(error);
    output.push(streamErrorEvent(model, message));
  });
  return output;
}

/**
 * Custom OpenAI-compatible gateways do not all auto-key prompt caches. Pi can
 * send a stable session identity, but for an unknown endpoint it intentionally
 * avoids adding `prompt_cache_key` by default. Add the cc-haha-style identity
 * when requested, then retry once without cache-specific fields if the gateway
 * rejects them before producing any visible output.
 */
function streamWithPromptCacheFallback(
  createStream: (model: any, usePromptCache: boolean) => any,
  model: any,
  createAssistantMessageEventStream: () => any,
  onNotice: (message: string) => void,
): any {
  const output = createAssistantMessageEventStream();
  void (async () => {
    const firstAttempt = createStream(model, true);
    let visible = false;
    let completed = false;
    for await (const event of firstAttempt) {
      if (!visible && event.type === "error" && isPromptCacheParameterRejection(event.error?.errorMessage)) {
        onNotice("中转站不接受 prompt cache 参数，已自动关闭会话缓存标记并重试；后续仍会保留对话内容。");
        const fallback = createStream(model, false);
        for await (const fallbackEvent of fallback) {
          if (hasVisibleStreamOutput(fallbackEvent)) visible = true;
          if (fallbackEvent.type === "done" || fallbackEvent.type === "error") completed = true;
          output.push(fallbackEvent);
        }
        if (!completed) output.push(streamErrorEvent(model, "中转站重试后提前结束，没有返回完整结果。"));
        return;
      }
      if (hasVisibleStreamOutput(event)) visible = true;
      if (event.type === "done" || event.type === "error") completed = true;
      output.push(event);
    }
    if (!completed) output.push(streamErrorEvent(model, "中转站提前结束，没有返回完整结果。"));
    else output.end();
  })().catch((error) => {
    const message = error instanceof Error ? error.message : String(error);
    output.push(streamErrorEvent(model, message));
  });
  return output;
}

function stablePromptCacheKey(sessionId: string): string {
  // Pi and OpenAI cap prompt_cache_key at 64 characters. Session ids generated
  // by Kivo are already short, but truncating external ids keeps the wire value
  // valid without changing the identity for normal sessions.
  return sessionId.slice(0, 64);
}

/**
 * Diff an `edit` call from its own arguments.
 *
 * The tool's result text is just "edited path", so the change itself has to come
 * from the old/new strings the model sent. Deriving it here (rather than in the
 * renderer) keeps the payload small and means the web build gets the same data
 * without a second implementation.
 */
function diffFromEditArgs(args: unknown): { diff?: { lines: DiffLine[]; added: number; removed: number } } {
  if (!args || typeof args !== "object") return {};
  const record = args as Record<string, unknown>;
  if (typeof record.oldText !== "string" || typeof record.newText !== "string") return {};
  const lines = diffLines(record.oldText, record.newText);
  return { diff: { lines: compactDiff(lines), ...diffStats(lines) } };
}

/** One short line describing a tool call's target, for the transcript row. */
function summariseArgs(args: unknown): string | undefined {
  if (!args || typeof args !== "object") return undefined;
  const record = args as Record<string, unknown>;
  const path = record.path ?? record.target;
  if (typeof path === "string") return path;
  if (typeof record.pattern === "string") return record.pattern;
  return undefined;
}

const OFFLINE_REPLY =
  "当前处于离线演示模式：没有配置任何模型凭据，所以这条回复来自内置脚本。" +
  "在设置里填入 API Key，或在本机启动 Ollama，就能获得真实回答。";

export async function runOfflineTurn(deps: ChatDeps, prompt: string): Promise<string> {
  const systemPrompt = withScheduleContext(
    buildSystemPrompt(deps.agent, deps.skills, deps.workspace),
    deps.agent.id,
    deps.schedulePlan,
  );
  const tools = buildTools(deps.agent, {
    workspace: deps.workspace,
    roots: deps.agent.roots,
    artifactDir: deps.artifactDir,
    getArtifacts: deps.getArtifacts,
    // Forwarded so a stopped turn also stops any script it started.
    signal: deps.signal,
    trashDir: deps.trashDir,
    saveSchedule: deps.saveSchedule,
  });

  const header = `[离线] ${deps.agent.name} 收到：${prompt.slice(0, 60)}`;
  const body = [
    header,
    "",
    OFFLINE_REPLY,
    "",
    `系统提示词 ${systemPrompt.length} 字符，可用工具 ${tools.length} 个：${tools.map((t) => t.name).join("、") || "无"}。`,
  ].join("\n");

  for (const chunk of body.match(/[\s\S]{1,24}/g) ?? []) {
    // Offline replies are scripted, but they still stream; honouring the signal
    // keeps the stop button consistent between modes.
    if (deps.signal?.aborted) break;
    deps.onDelta(chunk);
    await new Promise((r) => setTimeout(r, 12));
  }
  deps.onDone(body);
  return body;
}

/** Stream one assistant turn through pi's agent loop. */
export async function runAgentTurn(
  deps: ChatDeps,
  prompt: string,
  history: { role: "user" | "assistant"; text: string }[],
  apiKey: string | undefined,
  spec: Channel,
  piProviders?: PiProviderService,
  reasoningLevel: ReasoningLevel = DEFAULT_REASONING_LEVEL,
  images: ImageContent[] = [],
  contextWindow?: number,
): Promise<string> {
  try {
    return await runAgentTurnInner(deps, prompt, history, apiKey, spec, piProviders, reasoningLevel, images, contextWindow);
  } catch (error) {
    // Provider construction fails before the agent exists, so the inner catch
    // never sees it. Reporting here is what makes "no key / wrong endpoint"
    // visible in the transcript instead of a silent stop.
    try {
      deps.onError(error instanceof Error ? error.message : String(error));
    } catch {
      // Diagnostics must never replace the provider error that the caller needs
      // to persist and show to the user.
    }
    throw error;
  }
}

async function runAgentTurnInner(
  deps: ChatDeps,
  prompt: string,
  history: { role: "user" | "assistant"; text: string }[],
  apiKey: string | undefined,
  spec: Channel,
  piProviders?: PiProviderService,
  reasoningLevel: ReasoningLevel = DEFAULT_REASONING_LEVEL,
  images: ImageContent[] = [],
  contextWindow?: number,
): Promise<string> {
  const [{ Agent }, piAi] = await Promise.all([
    import("@earendil-works/pi-agent-core"),
    import("@earendil-works/pi-ai"),
  ]);
  const { createAssistantMessageEventStream } = piAi;
  let models: any;
  let model: any;
  let customReasoning = false;
  let turnReasoningDisabled = false;
  const supportMode = spec.reasoningSupport ?? "auto";
  // 留空的视觉模型等于主模型（表单上写的就是这个意思），所以这里不再因为没填
  // 单独一栏就拒绝图片；真正不支持识图的模型会让接口自己报错。
  //
  // 请求模型只在本轮带图片时才切换。声明给 provider 的能力则是另一件事：
  // pi-ai 依据模型的 input 列表决定要不要把图片发出去，声明成 ["text"] 时它
  // 不报错，只把图片换成 "(image omitted: ...)" 占位符——于是模型"说"自己看不见。
  const requestModelId = images?.length ? visionModelOf(spec) || undefined : undefined;
  const requestModel = requestModelId ?? spec.model;
  const declaredInput = modelInputFor(spec);
  const cacheKey = reasoningCacheKey(spec, requestModel);

  if (spec.piProviderId) {
    if (!piProviders) throw new Error("Pi Provider 运行时未初始化");
    const runtime = await piProviders.chatRuntime(spec.piProviderId, requestModelId ?? spec.model);
    models = runtime.models;
    model = runtime.model;
  } else {
    const [{ createModels, createProvider }, api] = await Promise.all([
      Promise.resolve(piAi),
      loadChannelApi(spec.apiFormat),
    ]);
    const baseUrl = providerBaseUrl(spec);
    models = createModels();
    const apiId = piApiForFormat(spec.apiFormat);
    const now = Date.now();
    const rejectedUntil = reasoningRejections.get(cacheKey) ?? 0;
    if (rejectedUntil <= now) reasoningRejections.delete(cacheKey);
    customReasoning = resolveReasoningSupport(supportMode, requestModel, spec.apiFormat)
      && !(supportMode === "auto" && rejectedUntil > now);

    // The provider must declare which wire protocol it speaks. Without `api`,
    // pi-ai refuses the provider at construction time.
    const provider = createProvider({
      id: "unix",
      name: "Kivo",
      baseUrl,
      auth: {
        apiKey: {
          name: spec.name,
          resolve: async (): Promise<AuthResult | undefined> => {
            if (spec.auth === "both_with_empty_key") {
              return {
                auth: {
                  apiKey: "",
                  headers: { authorization: "Bearer ", "x-api-key": "" },
                },
              };
            }
            if (!apiKey) return undefined;
            if (spec.auth === "x_api_key") {
              return { auth: { apiKey: "", headers: { "x-api-key": apiKey } } };
            }
            return { auth: { apiKey } };
          },
        },
      },
      models: [
        {
          id: requestModelId ?? spec.model,
          name: requestModelId ?? spec.model,
          api: apiId,
          provider: "unix",
          baseUrl,
          input: declaredInput,
          cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
          reasoning: customReasoning,
          ...(spec.apiFormat === "openai_chat"
            ? { compat: { supportsReasoningEffort: customReasoning } }
            : {}),
          contextWindow: contextWindow ?? DEFAULT_CONTEXT_WINDOW,
          maxTokens: 8_192,
        },
      ] as any,
      api: { [apiId]: api } as any,
    });
    models.setProvider(provider);
    model = models.getModel("unix", requestModelId ?? spec.model) as any;
  }

  if (!model) throw new Error(`模型未注册: ${requestModelId ?? spec.model}`);
  if (contextWindow) {
    model = { ...model, contextWindow };
  }

  const systemPrompt = withScheduleContext(
    buildSystemPrompt(deps.agent, deps.skills, deps.workspace),
    deps.agent.id,
    deps.schedulePlan,
  );
  const tools = buildTools(deps.agent, {
    workspace: deps.workspace,
    roots: deps.agent.roots,
    artifactDir: deps.artifactDir,
    getArtifacts: deps.getArtifacts,
    signal: deps.signal,
    trashDir: deps.trashDir,
    saveSchedule: deps.saveSchedule,
    // Any agent that declares `generate_image` gets the capability; which agents
    // may draw is decided by the agent definition, not by a hardcoded id here.
    // The generator itself refuses when the channel has no image model/key.
    generateImage: spec.image?.enabled && spec.image.model
      ? createFigureImageGenerator({
        channel: spec,
        workspace: deps.workspace,
        outputDir: deps.artifactDir,
        apiKey: deps.imageApiKey ?? apiKey,
      })
      : undefined,
  });

  const agent = new Agent({
    initialState: {
      systemPrompt,
      model,
      thinkingLevel: reasoningLevel,
      tools,
      // Pi Agent assistant history uses content blocks, unlike new text prompts.
      messages: history.map((m) => ({
        role: m.role,
        content: [{ type: "text", text: m.text }],
      })) as any,
    },
    sessionId: deps.sessionId,
    streamFn: (m: any, ctx: any, opts: any) => {
      const cacheCapable = !spec.piProviderId
        && (spec.apiFormat === "openai_chat" || spec.apiFormat === "openai_responses")
        && Boolean(deps.sessionId);
      const createStream = (nextModel: any, usePromptCache = true) => {
        const cacheKey = cacheCapable && usePromptCache ? stablePromptCacheKey(deps.sessionId!) : undefined;
        const cacheCompat = cacheCapable
          ? {
            ...nextModel.compat,
            sendSessionAffinityHeaders: Boolean(cacheKey),
            sessionAffinityFormat: "openai",
          }
          : nextModel.compat;
        const requestModel = cacheCapable ? { ...nextModel, compat: cacheCompat } : nextModel;
        const originalOnPayload = opts?.onPayload;
        const requestOptions = cacheCapable
          ? {
            ...opts,
            // `short` keeps Pi's normal provider defaults while the payload
            // hook supplies the stable key for custom OpenAI-compatible URLs.
            cacheRetention: opts?.cacheRetention ?? "short",
            onPayload: async (payload: unknown, payloadModel: unknown) => {
              const nextPayload = await originalOnPayload?.(payload, payloadModel);
              const body = nextPayload ?? payload;
              if (!cacheKey || !body || typeof body !== "object" || Array.isArray(body)) return body;
              const record = body as Record<string, unknown>;
              return record.prompt_cache_key === undefined
                ? { ...record, prompt_cache_key: cacheKey }
                : record;
            },
          }
          : { ...opts, onPayload: originalOnPayload };
        return models.streamSimple(requestModel, ctx, requestOptions);
      };
      const createStreamWithCacheFallback = (nextModel: any) => cacheCapable
        ? streamWithPromptCacheFallback(
          createStream,
          nextModel,
          createAssistantMessageEventStream,
          (notice) => deps.onCompatibilityNotice?.(notice),
        )
        : createStream(nextModel, false);
      if (!spec.piProviderId && customReasoning && reasoningLevel !== "off" && !turnReasoningDisabled) {
        return streamWithReasoningFallback(
          createStreamWithCacheFallback,
          m,
          createAssistantMessageEventStream,
          (notice) => deps.onCompatibilityNotice?.(notice),
          () => {
            turnReasoningDisabled = true;
            if (supportMode === "auto") reasoningRejections.set(cacheKey, Date.now() + REASONING_REJECTION_TTL_MS);
          },
        );
      }
      if (!spec.piProviderId && turnReasoningDisabled) {
        return createStreamWithCacheFallback({ ...m, reasoning: false, compat: { ...m.compat, supportsReasoningEffort: false } }) as any;
      }
      return createStreamWithCacheFallback(m) as any;
    },
  });

  let full = "";
  let fullThinking = "";
  let currentMessageThinking = "";
  let usage: TokenUsage | undefined;
  let streamError: string | null = null;
  const started = new Map<string, number>();
  const unsubscribe = agent.subscribe((event: any) => {
    if (event.type === "message_start" && event.message?.role === "assistant") {
      currentMessageThinking = "";
      return;
    }

    if (event.type === "message_update" && event.assistantMessageEvent?.type === "text_delta") {
      full += event.assistantMessageEvent.delta;
      deps.onDelta(event.assistantMessageEvent.delta);
      return;
    }

    if (event.type === "message_update" && event.assistantMessageEvent?.type === "thinking_delta") {
      const delta = event.assistantMessageEvent.delta;
      currentMessageThinking += delta;
      fullThinking += delta;
      deps.onThinkingDelta?.(delta);
      return;
    }

    if (event.type === "message_end" && event.message?.role === "assistant") {
      const finalThinking = Array.isArray(event.message.content)
        ? event.message.content.filter((block: any) => block?.type === "thinking" && !block.redacted)
          .map((block: any) => typeof block.thinking === "string" ? block.thinking : "").join("")
        : "";
      if (finalThinking && finalThinking.startsWith(currentMessageThinking)) {
        const suffix = finalThinking.slice(currentMessageThinking.length);
        if (suffix) {
          fullThinking += suffix;
          deps.onThinkingDelta?.(suffix);
        }
      } else if (finalThinking && !currentMessageThinking) {
        fullThinking += finalThinking;
        deps.onThinkingDelta?.(finalThinking);
      }

      const reported = normalizeReportedUsage(event.message.usage);
      if (reported) {
        usage = {
          input: (usage?.input ?? 0) + reported.input,
          output: (usage?.output ?? 0) + reported.output,
          cacheRead: (usage?.cacheRead ?? 0) + reported.cacheRead,
          cacheWrite: (usage?.cacheWrite ?? 0) + reported.cacheWrite,
          totalTokens: (usage?.totalTokens ?? 0) + reported.totalTokens,
          ...((usage?.reasoning !== undefined || reported.reasoning !== undefined)
            ? { reasoning: (usage?.reasoning ?? 0) + (reported.reasoning ?? 0) }
            : {}),
        };
        deps.onUsage?.(usage);
      }

      if (event.message.stopReason === "error") {
        streamError = event.message.errorMessage || "模型请求失败";
      }
      return;
    }

    // Surface tool activity so the UI can show what the agent did to the disk.
    if (event.type === "tool_execution_start") {
      started.set(event.toolCallId, Date.now());
      deps.onToolCall?.({
        id: event.toolCallId,
        name: event.toolName ?? "tool",
        target: summariseArgs(event.args),
        status: "running",
      });
      return;
    }

    if (event.type === "tool_execution_end") {
      const began = started.get(event.toolCallId);
      deps.onToolCall?.({
        id: event.toolCallId,
        name: event.toolName ?? "tool",
        target: summariseArgs(event.args),
        status: event.isError ? "error" : "ok",
        output: typeof event.result === "string" ? event.result : JSON.stringify(event.result, null, 2),
        artifact: (event.result as { details?: { artifact?: GeneratedArtifact } } | undefined)?.details?.artifact,
        durationMs: began ? Date.now() - began : undefined,
        ...(event.toolName === "edit" && !event.isError ? diffFromEditArgs(event.args) : {}),
      });
    }
  });

  // Abort before starting: nothing has been sent, so nothing to cancel.
  if (deps.signal?.aborted) {
    unsubscribe();
    return full;
  }

  // pi exposes abort() on the agent; wire it to the caller's signal. Listening
  // with { once: true } means a long turn does not accumulate listeners.
  const onAbort = () => {
    void agent.abort();
  };
  deps.signal?.addEventListener("abort", onAbort, { once: true });

  try {
    await agent.prompt(prompt as any, images);
    if (streamError) throw new Error(streamError);
    deps.onDone(full, {
      ...(fullThinking ? { thinking: fullThinking } : {}),
      ...(usage ? { usage } : {}),
    });
    return full;
  } finally {
    deps.signal?.removeEventListener("abort", onAbort);
    unsubscribe();
  }
}

function providerBaseUrl(spec: Channel): string {
  const baseUrl = (spec.baseUrl ?? "https://api.openai.com/v1").replace(/\/+$/, "");
  // Pi's Anthropic transport appends /v1/messages itself. Our channel presets
  // store /v1 because the model-list endpoint is relative to that prefix.
  if (spec.apiFormat === "anthropic" && /\/v1$/i.test(baseUrl)) {
    const withoutVersion = baseUrl.slice(0, -3);
    return withoutVersion || new URL(baseUrl).origin;
  }
  return baseUrl;
}

async function loadChannelApi(format: ApiFormat) {
  switch (format) {
    case "openai_chat": {
      const { openAICompletionsApi } = await import(
        "@earendil-works/pi-ai/api/openai-completions.lazy"
      );
      return openAICompletionsApi();
    }
    case "openai_responses": {
      const { openAIResponsesApi } = await import(
        "@earendil-works/pi-ai/api/openai-responses.lazy"
      );
      return openAIResponsesApi();
    }
    case "anthropic": {
      const { anthropicMessagesApi } = await import(
        "@earendil-works/pi-ai/api/anthropic-messages.lazy"
      );
      return anthropicMessagesApi();
    }
    case "gemini": {
      const { googleGenerativeAIApi } = await import(
        "@earendil-works/pi-ai/api/google-generative-ai.lazy"
      );
      return googleGenerativeAIApi();
    }
  }
}

/**
 * Produce a compact summary for one session.
 *
 * Built on `runAgentTurn` rather than a fresh provider call: the channel, API key,
 * reasoning fallback, prompt-cache handling and error reporting are already solved
 * there, and a second code path would drift.
 *
 * The summariser runs with no tools. cc-haha does the same for the same reason — a
 * tool-capable model will sometimes answer a summarisation prompt by calling a
 * tool, which burns the single turn it is allowed and returns no text at all.
 *
 * These three helpers are imported statically rather than on first use. A module
 * reached by both a static and a dynamic import trips a Rolldown finaliser panic
 * ("Symbol `X` in module … is not in any chunk") while the Windows bundle is
 * rendered, and compaction only runs once per session, so there is nothing to
 * gain from deferring the import.
 */
export async function runCompactSummary(
  deps: ChatDeps,
  messages: readonly { role: "user" | "assistant" | "tool"; text: string }[],
  apiKey: string | undefined,
  spec: Channel,
  piProviders?: PiProviderService,
  reasoningLevel: ReasoningLevel = DEFAULT_REASONING_LEVEL,
): Promise<string> {
  const prompt = buildCompactPrompt({
    transcript: renderTranscript(messages),
    agentName: deps.agent?.name,
  });

  const compactDeps: ChatDeps = {
    ...deps,
    // No tools: the summariser must not act on the conversation it is reading.
    agent: { ...deps.agent, tools: [] } as AgentDef,
    // Swallow streamed deltas. The summary lands in the transcript once, and
    // streaming it would look like a normal reply the user can interrupt.
    onDelta: () => {},
    onThinkingDelta: () => {},
    onToolCall: () => {},
  };

  const reply = await runAgentTurn(
    compactDeps,
    prompt,
    [],
    apiKey,
    spec,
    piProviders,
    reasoningLevel,
    [],
    undefined,
  );

  const summary = extractSummary(reply);
  if (!summary) throw new Error("模型没有返回摘要内容");
  return summary;
}
