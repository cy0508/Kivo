/**
 * Base-URL validation.
 *
 * settings.json is hand-editable, and a mistyped base URL otherwise surfaces as a
 * provider that never answers — the user sees a spinner and no explanation. The
 * check is deliberately narrow: it catches the mistakes people actually make
 * (missing scheme, trailing slash duplicated later, a plain hostname, a path where
 * a host belongs) and accepts anything else.
 */

export type UrlCheck =
  | { ok: true; normalized: string }
  | { ok: false; reason: string; kind: "syntax" | "insecure" };

export function checkBaseUrl(input: string | undefined): UrlCheck {
  if (input === undefined || input.trim() === "") {
    return { ok: false, reason: "Base URL 为空", kind: "syntax" };
  }

  const raw = input.trim();

  if (!/^https?:\/\//i.test(raw)) {
    return {
      ok: false,
      reason: "缺少 http:// 或 https:// 前缀。例如 https://api.openai.com/v1",
      kind: "syntax",
    };
  }

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return { ok: false, reason: "不是合法的 URL", kind: "syntax" };
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return { ok: false, reason: `不支持的协议 ${url.protocol}`, kind: "syntax" };
  }

  if (!url.hostname) {
    return { ok: false, reason: "缺少主机名", kind: "syntax" };
  }

  // A local endpoint over plain http is legitimate (Ollama); a remote one is not,
  // because the API key would travel in clear text.
  const isLocal =
    url.hostname === "127.0.0.1" ||
    url.hostname === "localhost" ||
    // WHATWG URL.hostname keeps brackets around IPv6 literals.
    url.hostname === "[::1]" ||
    url.hostname.endsWith(".local");
  if (url.protocol === "http:" && !isLocal) {
    return {
      ok: false,
      reason: "远程地址必须用 https，否则 API Key 会以明文传输",
      kind: "insecure",
    };
  }

  // Callers append "/chat/completions", so a trailing slash produces a double
  // slash that some gateways reject with a confusing 404.
  const normalized = raw.replace(/\/+$/, "");
  return { ok: true, normalized };
}
