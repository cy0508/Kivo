import { memo, Suspense, useState } from "react";
import MarkdownBody from "./MarkdownBody.lazy";
import ThinkingBlock from "./ThinkingBlock";
import TurnProcess from "./TurnProcess";
import GeneratedArtifactCard from "./GeneratedArtifactCard";
import type { ToolCallState } from "./ToolCall";
import type { StoredMessage } from "./env";

/**
 * One transcript entry.
 *
 * The assistant reply is Markdown, so it is rendered rather than shown raw —
 * a model that answers with a table or a code block is unreadable otherwise.
 * User turns stay plain text on purpose: echoing the user's own Markdown back at
 * them as formatted output makes it hard to see what was actually sent.
 *
 * Actions live in a hover row so a long transcript stays quiet, but they are
 * always reachable by keyboard focus within the article.
 */

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      className="msg-action"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 1400);
        } catch {
          // Clipboard may be denied; the button simply does nothing.
        }
      }}
      title="复制这条回复"
    >
      {copied ? "已复制" : "复制"}
    </button>
  );
}

function Message({
  message,
  workspace,
  index,
  streaming,
  toolCalls,
  canRegenerate,
  onRegenerate,
  onEdit,
}: {
  message: StoredMessage;
  workspace?: string;
  /** Stable position, used as the minimap anchor id. */
  index: number;
  streaming?: boolean;
  toolCalls?: ToolCallState[];
  canRegenerate?: boolean;
  onRegenerate?: () => void;
  onEdit?: (next: string) => void;
}) {
  const isUser = message.role === "user";
  const anchorId = `msg-${index}`;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(message.text);

  return (
    <article
      className={`msg ${message.role}`}
      id={anchorId}
      // The minimap reads these; only user prompts become anchors, because the
      // rail is meant to answer "where did I ask that".
      data-anchor-id={isUser ? anchorId : undefined}
      data-anchor-label={isUser ? message.text : undefined}
    >
      <header className="msg-head">
        <span className="msg-role">{isUser ? "你" : message.role === "tool" ? "工具" : "Kivo"}</span>

        {!streaming && (
          <span className="msg-actions">
            {isUser ? (
              onEdit && (
                <button
                  className="msg-action"
                  onClick={() => {
                    setDraft(message.text);
                    setEditing(true);
                  }}
                  title="编辑后重发"
                >
                  编辑
                </button>
              )
            ) : (
              <>
                <CopyButton text={message.text} />
                {canRegenerate && onRegenerate && (
                  <button className="msg-action" onClick={onRegenerate} title="重新生成">
                    重试
                  </button>
                )}
              </>
            )}
          </span>
        )}
      </header>

      {isUser ? (
        editing ? (
          <div className="msg-edit">
            <textarea
              value={draft}
              autoFocus
              rows={Math.min(8, draft.split("\n").length + 1)}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") setEditing(false);
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  const next = draft.trim();
                  if (next) {
                    onEdit?.(next);
                    setEditing(false);
                  }
                }
              }}
            />
            <div className="msg-edit-actions">
              <button
                className="ghost-btn"
                onClick={() => {
                  const next = draft.trim();
                  if (next) {
                    onEdit?.(next);
                    setEditing(false);
                  }
                }}
                disabled={!draft.trim()}
              >
                重发
              </button>
              <button className="ghost-btn" onClick={() => setEditing(false)}>取消</button>
            </div>
          </div>
        ) : (
          <div className="msg-body user-body">{message.text}</div>
        )
      ) : (
        <>
          {toolCalls && toolCalls.length > 0 && (
            <TurnProcess calls={toolCalls} streaming={streaming} workspace={workspace} />
          )}

          {(message.thinking?.trim() || (streaming && !message.text.trim())) && (
            <ThinkingBlock content={message.thinking ?? ""} active={Boolean(streaming)} />
          )}
          {(message.text.trim() || !streaming) && (
            <div className="msg-body">
              {/*
                The Markdown renderer is a lazy chunk (~432 kB of
                react-markdown et al.). The fallback is plain text in the
                same .msg-body, so a slow first load shows readable content
                in the right place instead of a spinner or a layout shift.
              */}
              <Suspense fallback={<div className="markdown">{message.text}</div>}>
                <MarkdownBody text={message.text} streaming={streaming} />
              </Suspense>
              {streaming && <span className="caret" aria-hidden="true" />}
            </div>
          )}
          {!streaming && (message.usage || message.usageStatus === "not_reported") && (
            <div className="msg-usage" title="显示模型接口返回的用量；没有用量记录时不会推定为零。">
              {message.usage ? (
                <>
                  <span>输入 {message.usage.input.toLocaleString()}</span>
                  <span>输出 {message.usage.output.toLocaleString()}</span>
                  <span>缓存读取 {message.usage.cacheRead.toLocaleString()}</span>
                  {message.usage.cacheWrite > 0 && <span>缓存写入 {message.usage.cacheWrite.toLocaleString()}</span>}
                </>
              ) : <span>接口未返回用量</span>}
            </div>
          )}
          {!streaming && message.artifacts?.length ? (
            <div className="generated-artifacts" aria-label="生成的文件">
              {message.artifacts.map((artifact) => (
                <GeneratedArtifactCard key={`${artifact.source ?? "generated"}:${artifact.path}`} artifact={artifact} workspace={workspace} />
              ))}
            </div>
          ) : null}
        </>
      )}
    </article>
  );
}

export default memo(Message);
