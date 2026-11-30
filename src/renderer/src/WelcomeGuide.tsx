import { useEffect, useRef, useState } from "react";
import type { AgentRow } from "./env";
import { defaultAgentAvatar } from "./agentProfiles";
import { CloseIcon } from "./Icons";

/**
 * First-run guide.
 *
 * The app opens on an agent's empty state, which is good for a returning user and
 * opaque for a new one: eight agents, a workspace folder to pick, a model channel
 * to configure, and no statement of which order those go in. This is one screen
 * that says it, once.
 *
 * Shown only when the user has never dismissed it, and reopenable from 设置 →
 * 通用. It is not a modal that blocks work: the backdrop is dismissible and the
 * primary action is "开始使用", not a mandatory wizard.
 */

const STORAGE_KEY = "unix.welcomeSeen";

export function hasSeenWelcome(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === "true";
  } catch {
    // Storage blocked: do not show the guide on every launch, since the user
    // cannot dismiss it persistently.
    return true;
  }
}

export function markWelcomeSeen(): void {
  try {
    localStorage.setItem(STORAGE_KEY, "true");
  } catch {
    // Nothing to do; the guide simply may reappear next launch.
  }
}

const STEPS = [
  {
    title: "选一个智能体",
    body: "左侧每个智能体有固定的工具和提示词。润色只管文字，绘图能跑代码，日程会生成时间线。",
  },
  {
    title: "配置模型渠道",
    body: "在「设置 → 模型」里填 API Key 和模型名。国内中转站、DeepSeek、Kimi 都按 OpenAI 兼容格式接。",
  },
  {
    title: "选择工作区",
    body: "需要读写文件的智能体要先选一个文件夹；聊天类智能体不用。所有文件操作都被限制在这个目录里。",
  },
];

export default function WelcomeGuide({
  agents,
  onClose,
  onOpenSettings,
}: {
  agents: readonly AgentRow[];
  onClose: () => void;
  onOpenSettings: () => void;
}) {
  const [step, setStep] = useState(0);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const backdropPressRef = useRef(false);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="welcome-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="welcome-title"
      onClick={(event) => {
        // Same rule as the other dialogs: only a press that started on the
        // backdrop dismisses, so selecting text inside does not close it.
        const startedOnBackdrop = backdropPressRef.current;
        backdropPressRef.current = false;
        if (startedOnBackdrop && event.target === event.currentTarget) onClose();
      }}
      onPointerDown={(event) => {
        backdropPressRef.current = event.target === event.currentTarget;
      }}
    >
      <div className="welcome-dialog">
        <header className="welcome-head">
          <div>
            <span className="welcome-eyebrow">欢迎使用 Kivo</span>
            <h2 className="welcome-title" id="welcome-title">
              三步开始第一件事
            </h2>
          </div>
          <button
            ref={closeRef}
            type="button"
            className="welcome-close"
            onClick={onClose}
            aria-label="关闭引导"
            title="关闭"
          >
            <CloseIcon size={14} />
          </button>
        </header>

        <div className="welcome-body">
          <ol className="welcome-steps">
            {STEPS.map((item, index) => (
              <li
                key={item.title}
                className={"welcome-step" + (step === index ? " is-current" : "")}
                onMouseEnter={() => setStep(index)}
                onFocus={() => setStep(index)}
                tabIndex={0}
              >
                <span className="welcome-step-index" aria-hidden="true">{index + 1}</span>
                <div>
                  <h3 className="welcome-step-title">{item.title}</h3>
                  <p className="welcome-step-body">{item.body}</p>
                </div>
              </li>
            ))}
          </ol>

          <div className="welcome-agents" aria-label="内置智能体">
            {agents.map((agent) => (
              <span className="welcome-agent" key={agent.id}>
                <img src={defaultAgentAvatar(agent.id)} alt="" width={22} height={22} />
                <span>{agent.name}</span>
              </span>
            ))}
          </div>
        </div>

        <footer className="welcome-foot">
          <p className="welcome-note">
            数据全部保存在本机。随时可以在「设置 → 通用」重新打开这份引导。
          </p>
          <div className="welcome-actions">
            <button type="button" className="welcome-secondary" onClick={onOpenSettings}>
              打开设置
            </button>
            <button type="button" className="welcome-primary" onClick={onClose}>
              开始使用
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
