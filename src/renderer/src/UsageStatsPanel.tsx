import { useEffect, useState } from "react";
import { formatTokens, type UsageStats } from "../../core/usageStats";

/**
 * Token usage, in settings.
 *
 * A student pays for these tokens, so the question is not "how many tokens did
 * this turn use" (the transcript already answers that) but "how much this month,
 * and on what". The panel answers in that order: a month of daily bars, then the
 * split by agent.
 *
 * Unreported turns are stated rather than folded into the total. A number that
 * silently omits half the work is worse than one that says so.
 */

const AGENT_LABEL: Record<string, string> = {
  humanize: "自然润色",
  figure: "科研绘图",
  files: "资料整理",
  schedule: "日程编排",
  inspiration: "灵感发散",
  companion: "贴心闲聊",
  paper: "论文写作",
  slides: "演示文稿",
};

function dayLabel(date: string): string {
  const [, month, day] = date.split("-");
  return `${Number(month)}/${Number(day)}`;
}

export default function UsageStatsPanel({ agentNames }: { agentNames?: Record<string, string> }) {
  const [stats, setStats] = useState<UsageStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    void window.unix
      .usageStats()
      .then((next) => {
        if (alive) setStats(next);
      })
      .catch((cause) => {
        if (alive) setError(String(cause));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  if (loading) {
    return <p className="usage-empty" role="status">正在统计用量…</p>;
  }
  if (error) {
    return <p className="usage-empty is-error" role="alert">读取用量失败：{error}</p>;
  }
  if (!stats || stats.totals.turns === 0) {
    return (
      <p className="usage-empty">
        最近 30 天还没有可统计的用量。模型接口返回用量后，这里会显示每天的消耗。
      </p>
    );
  }

  const peak = Math.max(1, ...stats.days.map((day) => day.totalTokens));
  const busiest = [...stats.days].sort((a, b) => b.totalTokens - a.totalTokens)[0];
  const nameOf = (agentId: string) => agentNames?.[agentId] ?? AGENT_LABEL[agentId] ?? agentId;

  return (
    <div className="usage">
      <div className="usage-summary">
        <div className="usage-metric">
          <span className="usage-metric-label">最近 30 天</span>
          <span className="usage-metric-value">{formatTokens(stats.totals.totalTokens)}</span>
        </div>
        <div className="usage-metric">
          <span className="usage-metric-label">输入</span>
          <span className="usage-metric-value">{formatTokens(stats.totals.input)}</span>
        </div>
        <div className="usage-metric">
          <span className="usage-metric-label">输出</span>
          <span className="usage-metric-value">{formatTokens(stats.totals.output)}</span>
        </div>
        <div className="usage-metric">
          <span className="usage-metric-label">缓存读取</span>
          <span className="usage-metric-value">{formatTokens(stats.totals.cacheRead)}</span>
        </div>
      </div>

      <section className="usage-section">
        <h3 className="settings-group-heading">每日用量</h3>
        <div className="usage-chart" role="img" aria-label={`最近 30 天每日 token 用量，最高一天 ${formatTokens(peak)}`}>
          {stats.days.map((day) => {
            const height = day.totalTokens === 0 ? 0 : Math.max(2, Math.round((day.totalTokens / peak) * 100));
            return (
              <div className="usage-bar-slot" key={day.date}>
                <div
                  className={"usage-bar" + (day.date === busiest?.date ? " is-peak" : "")}
                  style={{ height: `${height}%` }}
                  title={`${day.date}：${day.totalTokens.toLocaleString()} tokens（${day.turns} 次回复）`}
                />
                <span className="usage-bar-tick">{dayLabel(day.date)}</span>
              </div>
            );
          })}
        </div>
        <p className="settings-group-hint">
          只统计模型接口实际返回用量的回复；没有返回用量的 {stats.unreportedTurns} 次回复未计入，
          以免用估算值冒充真实消耗。
        </p>
      </section>

      <section className="usage-section">
        <h3 className="settings-group-heading">按智能体</h3>
        <ul className="usage-list">
          {stats.byAgent.map((row) => {
            const share = stats.totals.totalTokens > 0
              ? Math.round((row.totalTokens / stats.totals.totalTokens) * 100)
              : 0;
            return (
              <li className="usage-row" key={row.agentId}>
                <span className="usage-row-name">{nameOf(row.agentId)}</span>
                <span className="usage-row-bar" aria-hidden="true">
                  <span style={{ width: `${share}%` }} />
                </span>
                <span className="usage-row-value">
                  {formatTokens(row.totalTokens)}
                  <span className="usage-row-share">{share}%</span>
                </span>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
