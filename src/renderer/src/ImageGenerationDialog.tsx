import { useEffect, useRef, useState } from "react";

type ImageResult = { path: string; mediaType: string; dataUrl: string };

async function readReference(file: File) {
  if (!new Set(["image/png", "image/jpeg", "image/webp"]).has(file.type)) {
    throw new Error("参考图仅支持 PNG、JPEG 或 WebP 格式");
  }
  if (file.size > 12 * 1024 * 1024) throw new Error("参考图不能超过 12 MB");
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("读取参考图失败"));
    reader.onload = () => typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("读取参考图失败"));
    reader.readAsDataURL(file);
  });
  return { name: file.name, mediaType: file.type, data: dataUrl.slice(dataUrl.indexOf(",") + 1) };
}

export default function ImageGenerationDialog({
  channelId,
  channelName,
  workspace,
  onClose,
  onComplete,
}: {
  channelId: string;
  channelName: string;
  workspace: string;
  onClose: () => void;
  onComplete: (result: ImageResult) => void;
}) {
  const [prompt, setPrompt] = useState("");
  const [reference, setReference] = useState<{ name: string; mediaType: string; data: string } | null>(null);
  const [referencePreview, setReferencePreview] = useState<string | null>(null);
  const [result, setResult] = useState<ImageResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) onCloseRef.current();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [busy]);

  async function selectReference(file?: File) {
    if (!file) return;
    try {
      const next = await readReference(file);
      setReference(next);
      setReferencePreview(`data:${next.mediaType};base64,${next.data}`);
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanPrompt = prompt.trim();
    if (!cleanPrompt || busy) return;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const generated = await window.unix.generateImage({
        channelId,
        workspace,
        prompt: cleanPrompt,
        ...(reference ? { reference } : {}),
      });
      setResult(generated);
      onComplete(generated);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="imagegen-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (!busy && event.target === event.currentTarget) onClose();
      }}
    >
      <section className="imagegen-dialog" role="dialog" aria-modal="true" aria-labelledby="imagegen-title">
        <header className="imagegen-head">
          <div>
            <p className="imagegen-kicker">{channelName}</p>
            <h2 id="imagegen-title">图片生成</h2>
          </div>
          <button type="button" className="imagegen-close" onClick={onClose} disabled={busy} aria-label="关闭" title="关闭">
            ×
          </button>
        </header>

        <form className="imagegen-form" onSubmit={(event) => void submit(event)}>
          <label className="imagegen-field">
            <span>描述你想要的画面</span>
            <textarea
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
              placeholder="例如：一张简洁的校园社团招新海报，蓝绿色调，留出标题区域"
              maxLength={4000}
              rows={4}
              disabled={busy}
              autoFocus
            />
          </label>

          <div className="imagegen-reference-row">
            <div className="imagegen-reference-preview">
              {referencePreview ? <img src={referencePreview} alt="参考图预览" /> : <span aria-hidden="true">＋</span>}
            </div>
            <div className="imagegen-reference-copy">
              <strong>{reference ? reference.name : "添加参考图"}</strong>
              <span>可选，上传后将按描述编辑这张图片</span>
            </div>
            <label className="imagegen-file-button">
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                disabled={busy}
                onChange={(event) => {
                  void selectReference(event.target.files?.[0]);
                  event.target.value = "";
                }}
              />
              {reference ? "更换" : "选择图片"}
            </label>
            {reference && (
              <button
                type="button"
                className="imagegen-remove"
                onClick={() => {
                  setReference(null);
                  setReferencePreview(null);
                }}
                disabled={busy}
                title="移除参考图"
                aria-label="移除参考图"
              >
                ×
              </button>
            )}
          </div>

          {error && <p className="imagegen-error" role="alert">{error}</p>}

          {result && (
            <figure className="imagegen-result">
              <img src={result.dataUrl} alt={prompt.trim()} />
              <figcaption>
                <span>已保存到工作区</span>
                <code>{result.path}</code>
              </figcaption>
            </figure>
          )}

          <footer className="imagegen-footer">
            <span className="imagegen-destination">保存位置：{workspace}\generated-images</span>
            <button type="submit" className="imagegen-submit" disabled={busy || !prompt.trim()}>
              {busy ? <><span className="imagegen-spinner" aria-hidden="true" /> 正在生成…</> : result ? "再生成一张" : reference ? "编辑图片" : "生成图片"}
            </button>
          </footer>
        </form>
      </section>
    </div>
  );
}
