import { useState } from "react";
import type { ToolCallState } from "./ToolCall";
import FileTree from "./FileTree";

/**
 * Right-side work panel.
 *
 * A transcript answers "what was said"; this answers "what changed". Both are
 * needed: after an agent writes three files and runs a script, the user wants the
 * list of touched files without re-reading the conversation.
 *
 * Nothing here is inferred — the entries come from the tool calls the agent
 * actually made, so an empty panel genuinely means nothing was touched.
 */

export type WorkEntry = {
  path: string;
  action: "read" | "write" | "edit" | "delete" | "script" | "list" | "search";
  at: number;
};

const ACTION_LABEL: Record<WorkEntry["action"], string> = {
  read: "读取",
  write: "写入",
  edit: "编辑",
  delete: "删除",
  script: "运行",
  list: "列目录",
  search: "检索",
};

/** Map a tool call onto the panel vocabulary. */
export function toWorkEntry(call: ToolCallState): WorkEntry | null {
  const target = call.target?.trim();
  if (!target) return null;

  const action: WorkEntry["action"] =
    call.name === "read" ? "read"
    : call.name === "write" ? "write"
    : call.name === "edit" ? "edit"
    : call.name === "delete" ? "delete"
    : call.name === "run_script" ? "script"
    : call.name === "ls" ? "list"
    : call.name === "find" || call.name === "grep" ? "search"
    : "read";

  return { path: target, action, at: Date.now() };
}

/**
 * Collapse repeated touches of the same path to the last action.
 *
 * An agent that reads a file, edits it, then reads it again should show one row,
 * not three — the panel is about the current state of the workspace.
 */
export function summarise(entries: readonly WorkEntry[]): WorkEntry[] {
  const byPath = new Map<string, WorkEntry>();
  for (const entry of entries) {
    const previous = byPath.get(entry.path);
    // A delete wins over anything after it: the file is gone.
    if (previous?.action === "delete" && entry.action !== "write") continue;
    byPath.set(entry.path, entry);
  }
  return [...byPath.values()].sort((a, b) => b.at - a.at);
}

const CHANGED: readonly WorkEntry["action"][] = ["write", "edit", "delete", "script"];

export default function WorkPanel({
  entries,
  onClose,
  workspace,
}: {
  entries: WorkEntry[];
  onClose: () => void;
  /** Needed by the file tab; the other tabs only read tool history. */
  workspace?: string | null;
}) {
  const [active, setActive] = useState<"files" | "changed" | "all">("files");
  const summary = summarise(entries);
  const changed = summary.filter((e) => CHANGED.includes(e.action));
  const shown = active === "all" ? summary : changed;

  const tabs = [
    { id: "files" as const, label: "文件", count: 0 },
    { id: "changed" as const, label: "变更", count: changed.length },
    { id: "all" as const, label: "全部", count: summary.length },
  ];

  return (
    <aside className="workpanel" aria-label="工作区变更">
      {/*
       * Tab strip following PI-Web’s TabBar: 36px tall, each tab separated by a
       * right border, the active one on the page surface. Arrow keys move between
       * tabs and Home/End jump to the ends — this looks like a browser tab strip,
       * so it has to behave like one.
       */}
      <div className="workpanel-tabs" role="tablist" aria-label="工作区视图">
        {tabs.map((tab, index) => {
          const isActive = tab.id === active;
          return (
            <div
              key={tab.id}
              role="tab"
              aria-selected={isActive}
              tabIndex={isActive ? 0 : -1}
              className={`workpanel-tab${isActive ? " is-active" : ""}`}
              onClick={() => setActive(tab.id)}
              onKeyDown={(event) => {
                if (event.target !== event.currentTarget) return;
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  setActive(tab.id);
                  return;
                }
                if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
                event.preventDefault();
                const next =
                  event.key === "Home" ? 0
                  : event.key === "End" ? tabs.length - 1
                  : (index + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
                setActive(tabs[next]!.id);
                (event.currentTarget.parentElement?.children[next] as HTMLElement)?.focus();
              }}
            >
              <span className="workpanel-tab-label">{tab.label}</span>
              {tab.count > 0 && <span className="workpanel-count">{tab.count}</span>}
            </div>
          );
        })}

        <span className="workpanel-tabs-spacer" />

        <button
          type="button"
          className="workpanel-close"
          onClick={onClose}
          title="收起面板 (Ctrl+Shift+B)"
          aria-label="收起面板"
        >
          <svg width="11" height="11" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
            <line x1="2" y1="2" x2="8" y2="8" />
            <line x1="8" y1="2" x2="2" y2="8" />
          </svg>
        </button>
      </div>

      <div className="workpanel-body">
        {active === "files" ? (
          <FileTree workspace={workspace ?? null} refreshKey={summary.length} />
        ) : shown.length === 0 ? (
          <p className="workpanel-empty">
            {active === "changed"
              ? "本轮还没有写入任何文件。"
              : "还没有工具调用记录。"}
          </p>
        ) : (
          <ul className="workpanel-list">
            {shown.map((entry) => (
              <li className="workpanel-row" key={`${entry.path}:${entry.action}`}>
                <span className={`workpanel-action is-${entry.action}`}>
                  {ACTION_LABEL[entry.action]}
                </span>
                <span className="workpanel-path" title={entry.path}>
                  {entry.path}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </aside>
  );
}