import type { Channel } from "./models";
import { getPreset } from "./models";
import { checkBaseUrl } from "./urlCheck";

/**
 * Provider health.
 *
 * "No credential required" is not the same as "usable". An Ollama slot needs a
 * server actually listening on its base URL; treating it as ready without
 * checking would let the UI promise a capability the machine does not have.
 *
 * The same applies to a hosted endpoint: "an API key exists" only means the key
 * is present, not that it is valid, that the model exists, or that the base URL
 * is reachable. The probe therefore spends one cheap request against the models
 * endpoint — which every OpenAI-compatible gateway exposes — so the answer the
 * user sees is measured rather than assumed.
 *
 * Probes are short and never throw: an unreachable endpoint is a normal answer.
 */

export type HealthResult = {
  ok: boolean;
  /** Short reason suitable for a status badge. */
  detail: string;
};

/**
 * Put the key on the wire the way this channel expects it.
 *
 * `both_with_empty_key` is not a workaround: Ollama and LM Studio want a token
 * present but unused, and one of them rejects a request that omits the header
 * entirely. `query_param` is how Google takes a key.
 */
function authHeaders(spec: Channel, apiKey: string | undefined): Record<string, string> {
  if (spec.auth === "query_param") return {};
  if (spec.auth === "both_with_empty_key") {
    return {
      authorization: `Bearer ${apiKey ?? ""}`,
      "x-api-key": apiKey ?? "",
    };
  }
  if (!apiKey) return {};
  switch (spec.auth) {
    case "x_api_key":
      return { "x-api-key": apiKey };
    default:
      return { authorization: `Bearer ${apiKey}` };
  }
}

function requestUrl(spec: Channel, base: string, path: string, apiKey?: string): string {
  const url = new URL(`${base}${path}`);
  if (spec.auth === "query_param" && apiKey) url.searchParams.set("key", apiKey);
  return url.toString();
}

function modelName(spec: Channel, value: unknown): string {
  const id = String(value ?? "");
  return spec.apiFormat === "gemini" ? id.replace(/^models\//, "") : id;
}

/** A hosted probe is a real network round trip, so it gets more room. */
const HOSTED_TIMEOUT_MS = 6000;

/**
 * Turn a transport failure into something the user can act on.
 *
 * Node's fetch throws `TypeError: fetch failed` with the real reason buried in
 * `error.cause` — so matching on `error.message` alone reports "连接失败：fetch
 * failed", which tells the user nothing and is exactly the case that matters most
 * (nothing is listening on the port).
 */
function describeFetchError(error: unknown, baseUrl: string): string {
  const outer = error instanceof Error ? error.message : String(error);
  const name = error instanceof Error ? error.name : "";

  // Unwrap the cause chain: undici nests the syscall error one or two levels down.
  const parts: string[] = [outer];
  let cursor: unknown = (error as { cause?: unknown })?.cause;
  for (let depth = 0; depth < 4 && cursor; depth += 1) {
    if (cursor instanceof Error) {
      parts.push(cursor.message);
      const code = (cursor as NodeJS.ErrnoException).code;
      if (code) parts.push(code);
      cursor = (cursor as { cause?: unknown }).cause;
    } else {
      parts.push(String(cursor));
      break;
    }
  }
  const message = parts.join(" | ");

  if (name === "AbortError" || /aborted|timeout/i.test(message)) {
    return `连接超时：${baseUrl} 没有在限定时间内响应。检查地址是否正确、本机能否访问该域名。`;
  }
  if (/ENOTFOUND|getaddrinfo/i.test(message)) {
    return `域名解析失败：找不到 ${baseUrl} 的主机。检查拼写，或确认网络可用。`;
  }
  if (/ECONNREFUSED/i.test(message)) {
    return `连接被拒绝：${baseUrl} 上没有服务在监听。若这是本地服务，请先启动它。`;
  }
  if (/CERT|SSL|TLS|self.signed/i.test(message)) {
    return `TLS 校验失败：${baseUrl} 的证书不被信任。自签证书需要另行配置。`;
  }
  return `连接失败：${message}`;
}

/** Map an HTTP status to the most likely cause, which is not always the status text. */
function describeStatus(status: number, model: string | undefined): string {
  if (status === 401 || status === 403) {
    return `鉴权失败（HTTP ${status}）：API Key 无效、过期或没有该模型的权限。`;
  }
  if (status === 404) {
    return model
      ? `模型或接口不存在（HTTP 404）：确认模型名 "${model}" 和 Base URL 是否匹配。`
      : `接口不存在（HTTP 404）：检查 Base URL 是否需要包含 /v1 之类的路径前缀。`;
  }
  if (status === 429) {
    return "被限流（HTTP 429）：请求过于频繁或额度已用完。稍后重试或检查配额。";
  }
  if (status >= 500) {
    return `服务端错误（HTTP ${status}）：问题在提供方一侧，稍后重试。`;
  }
  return `服务返回 HTTP ${status}。`;
}

/**
 * List the models a channel actually serves.
 *
 * The form offers these as choices, because a model name typed from memory is the
 * most common reason a working key looks broken: the gateway answers 404 and the
 * message does not say "you misspelled it".
 *
 * Failures are values, not exceptions - a channel that cannot list models is not an
 * error condition, and the form must stay usable.
 */
export async function fetchModels(
  channel: Channel,
  fetchImpl: typeof fetch = fetch,
  apiKey?: string,
): Promise<{ ok: true; models: string[] } | { ok: false; detail: string }> {
  const preset = getPreset(channel.presetId);
  const checkedUrl = checkBaseUrl(channel.baseUrl);
  if (!checkedUrl.ok && checkedUrl.kind === "insecure") return { ok: false, detail: checkedUrl.reason };
  if (!channel.baseUrl) return { ok: false, detail: "缺少 Base URL" };
  if ((preset?.needsApiKey ?? true) && !apiKey) return { ok: false, detail: "缺少 API Key" };

  const base = channel.baseUrl.replace(/\/$/, "");
  const path = preset?.modelsPath ?? "/models";
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), HOSTED_TIMEOUT_MS);
  try {
    const response = await fetchImpl(requestUrl(channel, base, path, apiKey), {
      signal: controller.signal,
      headers: authHeaders(channel, apiKey),
    });
    if (!response.ok) {
      return { ok: false, detail: describeStatus(response.status, channel.model) };
    }
    const body = (await response.json()) as {
      data?: { id?: string }[];
      // Anthropic and Gemini shape it differently; accept all three rather than
      // branching on the protocol, since this only needs the names.
      models?: { id?: string; name?: string }[];
    };
    const ids = [
      ...(body.data ?? []).map((m) => modelName(channel, m.id)),
      ...(body.models ?? []).map((m) => modelName(channel, m.id ?? m.name)),
    ].filter(Boolean);
    if (ids.length === 0) return { ok: false, detail: "接口没有返回模型列表" };
    return { ok: true, models: [...new Set(ids)].sort() };
  } catch (error) {
    return { ok: false, detail: describeFetchError(error, base) };
  } finally {
    clearTimeout(timer);
  }
}

export async function probeSpec(
  spec: Channel,
  fetchImpl: typeof fetch = fetch,
  apiKey?: string,
): Promise<HealthResult> {
  const preset = getPreset(spec.presetId);
  const checkedUrl = checkBaseUrl(spec.baseUrl);
  if (!checkedUrl.ok && checkedUrl.kind === "insecure") return { ok: false, detail: checkedUrl.reason };
  const needsKey = preset?.needsApiKey ?? true;

  if (!spec.baseUrl) {
    return { ok: false, detail: "缺少 Base URL，无法连接" };
  }
  // A local server needs no secret, so its absence is not a failure. Asking for
  // one is the fastest way to convince a user that this cannot work.
  if (needsKey && !apiKey) {
    return { ok: false, detail: "缺少 API Key，无法连接" };
  }

  // /models is the cheapest authenticated call an OpenAI-compatible gateway
  // exposes, and it fails the same way a completion would for a bad key or a
  // wrong base path. It does not prove the model name is valid, which is why
  // the 404 message asks the user to check both.
  const base = spec.baseUrl.replace(/\/$/, "");
  const path = preset?.modelsPath ?? "/models";
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), HOSTED_TIMEOUT_MS);
  try {
    const response = await fetchImpl(requestUrl(spec, base, path, apiKey), {
      signal: controller.signal,
      headers: authHeaders(spec, apiKey),
    });
    if (!response.ok) return { ok: false, detail: describeStatus(response.status, spec.model) };

    // A gateway that answers /models may still not serve the requested model.
    // Reporting a green badge without checking would be the same lie as before.
    let names: string[] = [];
    try {
      const body = (await response.json()) as {
        data?: { id?: string }[];
        models?: { id?: string; name?: string }[];
      };
      names = [
        ...(body.data ?? []).map((m) => modelName(spec, m.id)),
        ...(body.models ?? []).map((m) => modelName(spec, m.id ?? m.name)),
      ].filter(Boolean);
    } catch {
      // Some gateways return 200 with an unexpected body; treat as unverified.
    }

    if (names.length > 0 && spec.model && !names.includes(spec.model)) {
      const preview = names.slice(0, 3).join("、");
      return {
        ok: false,
        detail: `连接成功，但服务没有模型 "${spec.model}"。可用示例：${preview}` +
          (names.length > 3 ? " 等" : ""),
      };
    }

    return { ok: true, detail: "连接成功" };
  } catch (error) {
    return { ok: false, detail: describeFetchError(error, base) };
  } finally {
    clearTimeout(timer);
  }
}
