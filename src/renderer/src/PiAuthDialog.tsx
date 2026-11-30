import { useEffect, useRef, useState } from "react";
import { CloseIcon } from "./Icons";

type Provider = { id: string; name: string };
type LoginType = "api_key" | "oauth";
type AuthEvent = NonNullable<Awaited<ReturnType<typeof window.unix.piAuthRead>>["events"][number]>;

function safeAuthUrl(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol === "https:") return url.toString();
    if (url.protocol === "http:" && (url.hostname === "localhost" || url.hostname === "127.0.0.1")) {
      return url.toString();
    }
  } catch {
    return null;
  }
  return null;
}

export default function PiAuthDialog({
  provider,
  type,
  onClose,
  onComplete,
}: {
  provider: Provider;
  type: LoginType;
  onClose: () => void;
  onComplete: () => void;
}) {
  const [flowId, setFlowId] = useState<string | null>(null);
  const [events, setEvents] = useState<AuthEvent[]>([]);
  const [prompt, setPrompt] = useState<{ id: number; prompt: NonNullable<AuthEvent["prompt"]> } | null>(null);
  const [value, setValue] = useState("");
  const [status, setStatus] = useState<"starting" | "running" | "complete" | "failed" | "cancelled">("starting");
  const [error, setError] = useState<string | null>(null);
  const completionNotified = useRef(false);
  const onCompleteRef = useRef(onComplete);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  useEffect(() => {
    let active = true;
    let currentId: string | null = null;
    let cursor = 0;
    completionNotified.current = false;
    setFlowId(null);
    setEvents([]);
    setPrompt(null);
    setError(null);
    setStatus("starting");

    const run = async () => {
      try {
        currentId = await window.unix.piAuthStart(provider.id, type);
        if (!active) {
          await window.unix.piAuthCancel(currentId);
          return;
        }
        setFlowId(currentId);
        setStatus("running");

        while (active) {
          const snapshot = await window.unix.piAuthRead(currentId, cursor);
          cursor = snapshot.cursor;
          if (snapshot.events.length) {
            setEvents((current) => [...current, ...snapshot.events]);
            const nextPrompt = [...snapshot.events].reverse().find((item) => item.kind === "prompt");
            if (nextPrompt?.kind === "prompt" && nextPrompt.prompt) {
              setPrompt({ id: nextPrompt.id, prompt: nextPrompt.prompt });
              setValue("");
            }
          }
          if (snapshot.status !== "running") {
            setStatus(snapshot.status);
            if (snapshot.error) setError(snapshot.error);
            if (snapshot.status === "complete" && !completionNotified.current) {
              completionNotified.current = true;
              onCompleteRef.current();
            }
            break;
          }
          await new Promise((resolve) => setTimeout(resolve, 400));
        }
      } catch (cause) {
        if (active) {
          setStatus("failed");
          setError(cause instanceof Error ? cause.message : String(cause));
        }
      }
    };

    void run();
    return () => {
      active = false;
      if (currentId) void window.unix.piAuthCancel(currentId).catch(() => {});
    };
  }, [provider.id, type]);

  async function answerPrompt(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!flowId || !prompt) return;
    const result = await window.unix.piAuthAnswer(flowId, prompt.id, value);
    const accepted = typeof result === "boolean" ? result : result.accepted;
    if (!accepted) {
      setError("登录输入未被接受，请检查选项后重试。");
      return;
    }
    setPrompt(null);
    setValue("");
    setError(null);
  }

  async function cancel() {
    if (flowId && status === "running") {
      await window.unix.piAuthCancel(flowId).catch(() => {});
      setStatus("cancelled");
    }
    onClose();
  }

  const title = type === "oauth" ? "账户授权" : "Provider 登录";

  return (
    <div className="pi-auth-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) void cancel();
    }}>
      <section className="pi-auth-dialog" role="dialog" aria-modal="true" aria-labelledby="pi-auth-title">
        <header className="pi-auth-header">
          <div>
            <p className="pi-auth-eyebrow">{provider.name}</p>
            <h2 id="pi-auth-title">{title}</h2>
          </div>
          <button type="button" className="settings-dialog-close" onClick={() => void cancel()} title="关闭" aria-label="关闭">
            <CloseIcon size={14} />
          </button>
        </header>

        <div className="pi-auth-body" aria-live="polite">
          {status === "starting" && <p className="pi-auth-status">正在连接 Pi 认证流程…</p>}
          {status === "running" && !prompt && <p className="pi-auth-status">等待 Provider 响应…</p>}
          {events.map((item) => {
            if (item.kind !== "notify" || !item.event) return null;
            const authUrl = item.event.type === "auth_url" ? safeAuthUrl(item.event.url) : null;
            const verificationUrl = item.event.type === "device_code"
              ? safeAuthUrl(item.event.verificationUri)
              : null;
            return (
              <div className="pi-auth-event" key={item.id}>
                {item.event.type === "auth_url" && (
                  <>
                    <p>{item.event.instructions || "在浏览器中完成授权"}</p>
                    {authUrl && <a href={authUrl} target="_blank" rel="noreferrer">打开授权页面</a>}
                  </>
                )}
                {item.event.type === "device_code" && (
                  <>
                    <p>在 Provider 页面输入此设备码</p>
                    <strong className="pi-auth-code">{item.event.userCode}</strong>
                    {verificationUrl && <a href={verificationUrl} target="_blank" rel="noreferrer">打开验证页面</a>}
                  </>
                )}
                {(item.event.type === "info" || item.event.type === "progress") && <p>{item.event.message}</p>}
                {item.event.type === "info" && item.event.links?.map((link, index) => {
                  const href = safeAuthUrl(link.url);
                  return href ? <a key={`${item.id}-${index}`} href={href} target="_blank" rel="noreferrer">{link.label || href}</a> : null;
                })}
              </div>
            );
          })}

          {prompt && (
            <form className="pi-auth-prompt" onSubmit={(event) => void answerPrompt(event)}>
              <label htmlFor="pi-auth-input">{prompt.prompt.message}</label>
              {prompt.prompt.type === "select" ? (
                <select id="pi-auth-input" className="settings-input" value={value} onChange={(event) => setValue(event.target.value)} required>
                  <option value="" disabled>选择一项</option>
                  {prompt.prompt.options?.map((option) => (
                    <option key={option.id} value={option.id}>{option.label}{option.description ? ` · ${option.description}` : ""}</option>
                  ))}
                </select>
              ) : (
                <input
                  id="pi-auth-input"
                  className="settings-input"
                  type={prompt.prompt.type === "secret" ? "password" : "text"}
                  value={value}
                  placeholder={prompt.prompt.placeholder}
                  autoComplete="off"
                  onChange={(event) => setValue(event.target.value)}
                  autoFocus
                />
              )}
              <button className="quiet-button primary" type="submit" disabled={!value.trim()}>继续</button>
            </form>
          )}

          {status === "complete" && <p className="pi-auth-result is-ok">认证已完成，凭据已保存。</p>}
          {status === "cancelled" && <p className="pi-auth-result">登录已取消。</p>}
          {status === "failed" && <p className="pi-auth-result is-error">{error || "认证失败"}</p>}
          {error && status === "running" && <p className="pi-auth-result is-error" role="alert">{error}</p>}
        </div>

        <footer className="pi-auth-footer">
          <span className="pi-auth-status-text">{status === "running" ? "等待授权" : status === "complete" ? "已连接" : status === "failed" ? "需要重试" : ""}</span>
          <button type="button" className="quiet-button" onClick={() => void cancel()}>
            {status === "running" ? "取消" : "关闭"}
          </button>
        </footer>
      </section>
    </div>
  );
}
