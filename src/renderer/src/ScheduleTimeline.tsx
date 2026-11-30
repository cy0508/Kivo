import { useState } from "react";
import type { ScheduleFeedbackRating, SchedulePlan } from "../../core/schedule";
import { allScheduleStepsComplete, SCHEDULE_RATING_LABELS } from "../../core/schedule";

const RATINGS: ScheduleFeedbackRating[] = ["smooth", "okay", "neutral", "difficult"];

function formatDue(value: string | null): string {
  if (!value) return "时间待确认";
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})(.*)$/);
  if (!match) return value;
  const date = `${match[1]}年${Number(match[2])}月${Number(match[3])}日`;
  return `${date}${match[4] ? ` ${match[4].replace(/^T/, "")}` : ""}`;
}

export default function ScheduleTimeline({
  plan,
  busy = false,
  onClose,
  onToggleStep,
  onSubmitFeedback,
}: {
  plan: SchedulePlan;
  busy?: boolean;
  onClose: () => void;
  onToggleStep: (stepId: string, completed: boolean) => void;
  onSubmitFeedback: (rating: ScheduleFeedbackRating, note: string) => void;
}) {
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [rating, setRating] = useState<ScheduleFeedbackRating | null>(null);
  const [note, setNote] = useState("");
  const done = plan.steps.filter((step) => step.completed).length;
  const complete = allScheduleStepsComplete(plan);
  const archived = Boolean(plan.archivedAt);

  return (
    <div className="schedule-overlay" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section className="schedule-panel" role="dialog" aria-modal="true" aria-labelledby="schedule-title">
        <header className="schedule-panel-head">
          <div>
            <span className="schedule-eyebrow">日程追踪</span>
            <h2 id="schedule-title">{plan.title}</h2>
          </div>
          <button type="button" className="schedule-close" onClick={onClose} aria-label="关闭时间线">×</button>
        </header>

        {plan.summary && <p className="schedule-summary">{plan.summary}</p>}

        <div className="schedule-progress" aria-label={`已完成 ${done} 项，共 ${plan.steps.length} 项`}>
          <div className="schedule-progress-copy"><span>{done} / {plan.steps.length} 项完成</span><span>{archived ? "已归档" : complete ? "待反馈" : "进行中"}</span></div>
          <div className="schedule-progress-track"><span style={{ width: `${(done / plan.steps.length) * 100}%` }} /></div>
        </div>

        <ol className="schedule-steps">
          {plan.steps.map((step, index) => (
            <li key={step.id} className={`schedule-step${step.completed ? " is-complete" : ""}`}>
              <span className="schedule-step-rail" aria-hidden="true"><span /></span>
              <div className="schedule-step-content">
                <label className="schedule-step-check">
                  <input
                    type="checkbox"
                    checked={step.completed}
                    disabled={busy || archived}
                    onChange={(event) => onToggleStep(step.id, event.target.checked)}
                  />
                  <span className="schedule-step-index">{String(index + 1).padStart(2, "0")}</span>
                  <span className="schedule-step-title">{step.title}</span>
                </label>
                <time className="schedule-step-due">{formatDue(step.dueAt)}</time>
                {step.description && <p className="schedule-step-description">{step.description}</p>}
                {step.source && <span className="schedule-step-source">来源 · {step.source}</span>}
              </div>
            </li>
          ))}
        </ol>

        {plan.sources.length > 0 && (
          <div className="schedule-sources"><span>依据资料</span>{plan.sources.map((source) => <span key={source}>{source}</span>)}</div>
        )}

        {archived ? (
          <div className="schedule-archived">
            <span>计划已归档</span>
            {plan.feedback && <p>完成体验：{SCHEDULE_RATING_LABELS[plan.feedback.rating]}{plan.feedback.note ? ` · ${plan.feedback.note}` : ""}</p>}
          </div>
        ) : complete ? (
          feedbackOpen ? (
            <form className="schedule-feedback" onSubmit={(event) => {
              event.preventDefault();
              if (!rating || busy) return;
              onSubmitFeedback(rating, note.trim());
            }}>
              <div className="schedule-feedback-heading"><h3>这次安排执行得如何？</h3><span>完成反馈后归档计划</span></div>
              <div className="schedule-ratings" role="radiogroup" aria-label="选择完成体验">
                {RATINGS.map((item) => (
                  <button
                    key={item}
                    type="button"
                    role="radio"
                    aria-checked={rating === item}
                    className={`schedule-rating${rating === item ? " is-selected" : ""}`}
                    onClick={() => setRating(item)}
                  >{SCHEDULE_RATING_LABELS[item]}</button>
                ))}
              </div>
              <label className="schedule-feedback-note">
                <span>补充感受 <span>选填</span></span>
                <textarea value={note} maxLength={1200} rows={3} onChange={(event) => setNote(event.target.value)} placeholder="哪一步最有帮助？之后可以怎样安排得更好？" />
              </label>
              <div className="schedule-feedback-actions">
                <button type="button" className="schedule-secondary" onClick={() => setFeedbackOpen(false)}>稍后再说</button>
                <button type="submit" className="schedule-primary" disabled={!rating || busy}>{busy ? "正在保存…" : "提交并归档"}</button>
              </div>
            </form>
          ) : (
            <div className="schedule-complete-callout">
              <div><strong>所有节点都已完成</strong><span>留下简短反馈，归档这份计划。</span></div>
              <button type="button" className="schedule-primary" onClick={() => setFeedbackOpen(true)}>完成反馈</button>
            </div>
          )
        ) : (
          <p className="schedule-footnote">勾选已完成的节点；全部完成后可提交一次整体反馈。</p>
        )}
      </section>
    </div>
  );
}
