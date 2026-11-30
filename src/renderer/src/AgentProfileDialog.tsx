import { useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { CloseIcon } from "./Icons";
import { AGENT_AVATAR_OPTIONS, type AgentProfile } from "./agentProfiles";

export default function AgentProfileDialog({
  name: initialName,
  avatar: initialAvatar,
  role,
  onClose,
  onSave,
}: {
  name: string;
  avatar: string;
  role: string;
  onClose: () => void;
  onSave: (profile: AgentProfile) => void;
}) {
  const [name, setName] = useState(initialName);
  const [avatar, setAvatar] = useState(initialAvatar);
  const dialogRef = useRef<HTMLFormElement>(null);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalizedName = name.trim();
    if (!normalizedName) return;
    onSave({ name: normalizedName, avatar });
  }

  function dismissOnEscape(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      onClose();
      return;
    }
    if (event.key !== "Tab") return;

    const focusable = dialogRef.current?.querySelectorAll<HTMLElement>(
      'button:not(:disabled), input:not(:disabled)',
    );
    if (!focusable?.length) return;
    const first = focusable[0]!;
    const last = focusable[focusable.length - 1]!;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  const dialog = (
    <div
      className="agent-profile-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onKeyDown={dismissOnEscape}
    >
      <form
        ref={dialogRef}
        className="agent-profile-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="agent-profile-title"
        onSubmit={submit}
      >
        <div className="agent-profile-header">
          <h2 id="agent-profile-title">编辑智能体资料</h2>
          <button type="button" className="agent-profile-close" onClick={onClose} aria-label="关闭">
            <CloseIcon size={16} />
          </button>
        </div>

        <section className="agent-profile-preview" aria-describedby="agent-profile-role">
          <div className="agent-profile-grid" aria-hidden="true" />
          <div className="agent-profile-portrait-wrap">
            <img className="agent-profile-portrait" src={avatar} alt={`${name}头像预览`} width={104} height={104} />
          </div>
          <span className="agent-profile-preview-name" aria-live="polite">
            {name.trim() || "未命名智能体"}
          </span>
          <span className="agent-profile-preview-role" id="agent-profile-role">{role}</span>
          <span className="agent-profile-badge">Kivo 智能体</span>
        </section>

        <div className="agent-profile-body">
          <div className="agent-profile-control-heading">
            <span className="agent-profile-label">选择头像</span>
            <span className="agent-profile-selected-avatar">
              {AGENT_AVATAR_OPTIONS.find((option) => option.src === avatar)?.label ?? "自定义"}
            </span>
          </div>
          <div className="agent-profile-avatars" role="group" aria-label="选择头像">
            {AGENT_AVATAR_OPTIONS.map((option) => (
              <button
                key={option.src}
                type="button"
                className={`agent-profile-avatar${avatar === option.src ? " is-active" : ""}`}
                onClick={() => setAvatar(option.src)}
                aria-label={`选择${option.label}头像`}
                aria-pressed={avatar === option.src}
              >
                <img src={option.src} alt="" width={48} height={48} />
              </button>
            ))}
          </div>

          <label className="agent-profile-label" htmlFor="agent-profile-name">智能体名称</label>
          <input
            id="agent-profile-name"
            className="agent-profile-name"
            value={name}
            maxLength={32}
            autoFocus
            onChange={(event) => setName(event.target.value)}
          />
        </div>

        <div className="agent-profile-footer">
          <button type="button" className="quiet-button" onClick={onClose}>取消</button>
          <button type="submit" className="quiet-button primary" disabled={!name.trim()}>保存</button>
        </div>
      </form>
    </div>
  );

  // The session tree lives inside the scrolling sidebar, so the fixed overlay
  // must escape that subtree to avoid being clipped by the sidebar's overflow.
  return typeof document === "undefined" ? dialog : createPortal(dialog, document.body);
}
