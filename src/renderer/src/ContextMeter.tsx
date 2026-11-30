import { useEffect, useRef, useState } from "react";

/**
 * Context-window meter for the composer.
 *
 * Follows cc-haha's ContextUsageIndicator: a ring sized to the used fraction, the
 * percentage beside it, and a panel that opens upward with the remaining window, a
 * used/window readout, and a collapsible breakdown of what occupies it.
 *
 * The number is an estimate from character counts, and the panel says so. Tokens
 * cannot be counted exactly without the model's own vocabulary, and a meter that
 * silently pretends to be exact is worse than one that admits its precision: the
 * user would trust it right up to the request that gets rejected for length.
 */

export type ContextSnapshot = {
  model: string;
  usedTokens: number;
  maxTokens: number;
  percentage: number;
  categories: { name: string; tokens: number }[];
  estimated: boolean;
};

const RING_RADIUS = 6.25;
const CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

function ContextRing({ percentage }: { percentage: number | null }) {
  const arc = percentage === null ? 0 : Math.max(0, Math.min(100, percentage)) / 100;
  // Neutral ink until the window is genuinely tight; only then does the ring borrow
  // a status colour, so a half-full context does not look like a warning.
  const stroke =
    percentage !== null && percentage >= 90
      ? "var(--ds-error)"
      : percentage !== null && percentage >= 75
        ? "var(--ds-warning)"
        : "var(--ds-text-tertiary)";
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      className="ctx-ring"
      aria-hidden="true"
    >
      <circle cx="8" cy="8" r={RING_RADIUS} fill="none" stroke="var(--ds-border-default)" strokeWidth="2.5" />
      {arc > 0 && (
        <circle
          cx="8"
          cy="8"
          r={RING_RADIUS}
          fill="none"
          stroke={stroke}
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeDasharray={`${CIRCUMFERENCE} ${CIRCUMFERENCE}`}
          strokeDashoffset={CIRCUMFERENCE * (1 - arc)}
        />
      )}
    </svg>
  );
}

function formatNumber(n: number): string {
  return new Intl.NumberFormat().format(n);
}

function formatCompact(n: number): string {
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}

export default function ContextMeter({
  snapshot,
  loading,
  onCompact,
  compacting,
}: {
  snapshot: ContextSnapshot | null;
  loading: boolean;
  /** Summarise older turns. Omitted where compaction is not available. */
  onCompact?: () => void;
  /** A compaction is running; the button shows progress and refuses repeats. */
  compacting?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [breakdown, setBreakdown] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const percentage = snapshot ? Math.min(100, Math.max(0, snapshot.percentage)) : null;
  const remaining = percentage === null ? null : Math.max(0, 100 - percentage);
  const used = snapshot?.usedTokens ?? 0;
  const max = snapshot?.maxTokens ?? 0;

  return (
    <div className="ctx" ref={rootRef}>
      <button
        type="button"
        className="ctx-trigger"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={
          percentage === null
            ? "上下文用量"
            : `上下文已用 ${percentage.toFixed(0)}%`
        }
        title="上下文用量"
      >
        <ContextRing percentage={loading ? null : percentage} />
        {/* The bare percentage read as an unexplained number in the composer
            footer. The ring alone is not a label either — name the thing. */}
        <span className="ctx-label">上下文</span>
        <span className="ctx-percent mono">
          {loading ? "--" : percentage === null ? "--" : `${percentage.toFixed(0)}%`}
        </span>
      </button>

      {open && (
        <div className="ctx-panel" role="dialog" aria-label="上下文用量">
          <div className="ctx-head">
            <div className="ctx-head-text">
              <span className="ctx-title">上下文</span>
              <span className="ctx-model mono">{snapshot?.model ?? "未配置"}</span>
            </div>
            {snapshot?.estimated && <span className="ctx-badge">估算</span>}
          </div>

          {snapshot ? (
            <>
              <div className="ctx-remaining-row">
                <span className="ctx-remaining-label">剩余</span>
                <span className="ctx-remaining-value">{remaining?.toFixed(0)}%</span>
              </div>

              <div
                className="ctx-meter"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(percentage ?? 0)}
                aria-label="已用上下文"
              >
                <div className="ctx-meter-fill" style={{ width: `${percentage ?? 0}%` }} />
              </div>

              <p className="ctx-numbers">
                已使用 {formatNumber(used)} · 窗口 {max > 0 ? formatNumber(max) : "--"}
              </p>

              {snapshot.categories.length > 0 && (
                <div className="ctx-breakdown">
                  <button
                    type="button"
                    className="ctx-breakdown-toggle"
                    aria-expanded={breakdown}
                    onClick={() => setBreakdown((v) => !v)}
                  >
                    <span className="ctx-breakdown-label">
                      <svg
                        width="10"
                        height="10"
                        viewBox="0 0 12 12"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                        className={"ctx-caret" + (breakdown ? " is-open" : "")}
                      >
                        <path d="M4 2l4 4-4 4" />
                      </svg>
                      构成明细
                    </span>
                    <span className="ctx-breakdown-total mono">{formatCompact(used)}</span>
                  </button>
                  {breakdown &&
                    snapshot.categories.map((c) => {
                      const share = max > 0 ? Math.max(0.5, (c.tokens / max) * 100) : 0;
                      return (
                        <div className="ctx-cat" key={c.name}>
                          <div className="ctx-cat-row">
                            <span className="ctx-cat-name">{c.name}</span>
                            <span className="ctx-cat-tokens mono">
                              {formatNumber(c.tokens)}
                            </span>
                          </div>
                          <div className="ctx-cat-track">
                            <div className="ctx-cat-fill" style={{ width: `${share}%` }} />
                          </div>
                        </div>
                      );
                    })}
                </div>
              )}
            </>
          ) : (
            <p className="ctx-empty">
              {loading ? "正在统计…" : "还没有对话内容，发出第一条消息后这里会显示用量。"}
            </p>
          )}

          {onCompact && (
            <div className="ctx-actions">
              <button
                type="button"
                className="ctx-compact"
                onClick={onCompact}
                disabled={compacting || loading}
                title="把较早的对话总结成一段摘要，保留最近几轮原文"
              >
                {compacting ? "正在压缩…" : "压缩对话"}
              </button>
              <span className="ctx-actions-hint">
                {compacting ? "模型正在生成摘要，稍等" : "或输入 /compact"}
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
