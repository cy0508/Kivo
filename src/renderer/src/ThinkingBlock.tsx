import { useEffect, useId, useState } from "react";
import { CheckIcon, ChevronIcon, SpinnerIcon } from "./Icons";

export default function ThinkingBlock({ content, active }: { content: string; active: boolean }) {
  const [elapsed, setElapsed] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const contentId = useId();
  const hasContent = Boolean(content.trim());

  useEffect(() => {
    if (!active) return;
    const startedAt = Date.now();
    const interval = window.setInterval(() => {
      setElapsed(Math.floor((Date.now() - startedAt) / 1000));
    }, 1000);
    return () => window.clearInterval(interval);
  }, [active]);

  return (
    <section className="thinking-block" aria-label={hasContent ? "模型推理过程" : "模型处理中"}>
      <div className="thinking-block-head">
        <span className="thinking-block-indicator" aria-hidden="true">
          {active ? <SpinnerIcon size={13} /> : <CheckIcon size={12} />}
        </span>
        <span className="thinking-block-title">{hasContent ? "推理过程" : "模型处理中"}</span>
        <span className="thinking-block-divider" aria-hidden="true" />
        <span className="thinking-block-state" aria-live="polite">{active ? (hasContent ? "模型正在返回" : "等待响应") : "已完成"}</span>
        {active && <span className="thinking-block-time">{elapsed}s</span>}
        {hasContent && (
          <button
            className="thinking-block-toggle"
            type="button"
            aria-expanded={expanded}
            aria-controls={contentId}
            aria-label={`${expanded ? "收起" : "展开"}推理过程`}
            onClick={() => setExpanded((value) => !value)}
          >
            <span>{expanded ? "收起" : "展开"}</span>
            <ChevronIcon open={expanded} size={12} />
          </button>
        )}
      </div>
      {hasContent && (
        <div id={contentId} className="thinking-block-card" hidden={!expanded}>
          <div className="thinking-block-content">{content}</div>
        </div>
      )}
    </section>
  );
}
