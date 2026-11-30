import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronIcon, MoreIcon, PencilIcon, PlusIcon } from "./Icons";
import type { SessionMeta } from "./env";
import { DEFAULT_SESSION_TITLE } from "../../core/sessionTypes";
import AgentProfileDialog from "./AgentProfileDialog";
import type { AgentProfile } from "./agentProfiles";

/**
 * Sessions nested under their agent.
 *
 * The list used to be flat and grouped by date, which answered "what did I do
 * recently" but not "what was I doing with this agent" — and with six agents the
 * second question is the one that comes up, because each keeps its own context.
 *
 * Each agent is a row that expands to its own history. The group is collapsed by
 * default except for the active agent: a fresh sidebar showing 40 rows across four
 * agents is a wall, and the user came to continue one conversation.
 */

/** Rows a group shows before "show more"; PI-Web uses the same limit. */
const GROUP_VISIBLE_LIMIT = 6;
/** How many more each "show more" click reveals. */
const SHOW_MORE_STEP = 20;
const AGENT_ROLE_LABELS: Record<string, string> = {
  humanize: "中文表达润色",
  figure: "科研绘图 · 数据可视化",
  files: "资料整理 · 结构化归纳",
  schedule: "课程计划 · 日程编排",
  inspiration: "创意梳理 · 多角度发散",
  companion: "日常倾听 · 温和陪伴",
  paper: "文献研究 · 论文写作",
  slides: "故事线 · 原生 PPTX",
};

export type AgentSummary = {
  id: string;
  name: string;
  avatar: string;
};

/**
 * A session that was created but never used.
 *
 * The store stamps `createdAt` and `updatedAt` with the same instant, and only a
 * message or a rename moves the latter — so equal timestamps mean "nothing ever
 * happened in here". Those rows showed up as 「新的对话」, the exact words on the
 * "+" button that produced them, one per abandoned click. New sessions are no
 * longer written until the first message, but older builds created them eagerly,
 * so the filter still has work to do on existing data.
 *
 * The active one is exempt: hiding the row the user is looking at would make the
 * sidebar disagree with the transcript.
 */
function isUntouchedDraft(session: SessionMeta, activeSessionId: string | null): boolean {
  return session.id !== activeSessionId
    && session.title === DEFAULT_SESSION_TITLE
    && session.updatedAt === session.createdAt;
}

export default function AgentSessionTree({
  agents,
  sessions,
  activeAgentId,
  activeSessionId,
  query,
  onPickAgent,
  onOpen,
  onRename,
  onDelete,
  onArchive,
  onPin,
  onExport,
  onNew,
  onSaveAgent,
}: {
  agents: AgentSummary[];
  sessions: SessionMeta[];
  activeAgentId: string;
  activeSessionId: string | null;
  query: string;
  onPickAgent: (agentId: string) => void;
  onOpen: (session: SessionMeta) => void;
  onRename: (session: SessionMeta, title: string) => void;
  onDelete: (session: SessionMeta) => void;
  onArchive?: (session: SessionMeta) => void;
  onPin?: (session: SessionMeta) => void;
  /** Writes the transcript to a Markdown file the student can hand in. */
  onExport?: (session: SessionMeta) => void;
  onNew: (agentId: string) => void;
  onSaveAgent: (agentId: string, profile: AgentProfile) => void;
}) {
  // Open state per agent. Seeded from the active agent so the current thread is
  // always visible; everything else starts closed.
  const [open, setOpen] = useState<Record<string, boolean>>(() => ({ [activeAgentId]: true }));
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [confirming, setConfirming] = useState<string | null>(null);
  const [openActions, setOpenActions] = useState<string | null>(null);
  const [editingAgent, setEditingAgent] = useState<AgentSummary | null>(null);
  const agentEditTrigger = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!openActions) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest(".session-actions.is-open")) {
        setOpenActions(null);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpenActions(null);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [openActions]);

  const needle = query.trim().toLowerCase();

  /** Each agent with its sessions, filtered. A search opens every matching group. */
  const groups = useMemo(() => {
    return agents.map((agent) => {
      const all = sessions.filter((s) => s.agentId === agent.id && !isUntouchedDraft(s, activeSessionId));
      const matched = needle
        ? all.filter((s) => s.title.toLowerCase().includes(needle))
        : all;
      return { agent, all, matched };
    });
  }, [agents, sessions, needle, activeSessionId]);

  /**
   * How many rows each group shows before offering "show more".
   *
   * A group is capped at GROUP_VISIBLE_LIMIT rather than rendering everything:
   * one agent with 200 sessions would push the other three off the panel, and the
   * user cannot scan 200 rows anyway. Expanding reveals SHOW_MORE_STEP more at a
   * time, so a large history is reachable without a wall of text.
   *
   * A live search ignores the cap — a match the user cannot see is not a result.
   */
  const [more, setMore] = useState<Record<string, number>>({});
  const limitFor = (agentId: string) =>
    needle ? Number.POSITIVE_INFINITY : (more[agentId] ?? GROUP_VISIBLE_LIMIT);
  const showMore = (agentId: string) =>
    setMore((prev) => ({ ...prev, [agentId]: (prev[agentId] ?? GROUP_VISIBLE_LIMIT) + SHOW_MORE_STEP }));

  /** True when the group should render its rows. A live search overrides the fold. */
  const isOpen = (agentId: string) => (needle ? true : (open[agentId] ?? false));

  function toggle(agentId: string) {
    setOpen((prev) => ({ ...prev, [agentId]: !(prev[agentId] ?? false) }));
  }

  function commitRename(session: SessionMeta) {
    const title = draft.trim();
    if (title && title !== session.title) onRename(session, title);
    setEditing(null);
  }

  return (
    <div className="agent-tree">
      {groups.map(({ agent, all, matched }) => {
        const expanded = isOpen(agent.id);
        const isActiveAgent = agent.id === activeAgentId;
        const limit = limitFor(agent.id);
        const visible = matched.slice(0, limit);
        const hidden = Math.max(0, matched.length - visible.length);
        // Hide a group only when a search excluded all of it; an empty group with
        // no query still shows, because "this agent has no history yet" is
        // information the user needs to decide whether to start one.
        if (needle && matched.length === 0) return null;

        return (
          <div className="agent-group" key={agent.id}>
            <div className={`agent-group-head${isActiveAgent ? " is-active" : ""}`}>
              <button
                type="button"
                className="agent-group-toggle"
                onClick={() => {
                  if (!isActiveAgent) {
                    onPickAgent(agent.id);
                    setOpen((prev) => ({ ...prev, [agent.id]: true }));
                  } else {
                    toggle(agent.id);
                  }
                }}
                aria-expanded={expanded}
                aria-pressed={isActiveAgent}
                aria-controls={`agent-panel-${agent.id}`}
              >
                <span className="agent-avatar">
                  <img src={agent.avatar} alt="" width={36} height={36} />
                </span>
                <span className="agent-group-name">{agent.name}</span>
                {all.length > 0 && <span className="agent-group-count">{all.length}</span>}
                <span className="agent-chevron" aria-hidden="true">
                  <ChevronIcon open={expanded} />
                </span>
              </button>
              <button
                type="button"
                className="agent-avatar-edit"
                onClick={(event) => {
                  agentEditTrigger.current = event.currentTarget;
                  setEditingAgent(agent);
                }}
                title={`编辑${agent.name}`}
                aria-label={`编辑${agent.name}的名称和头像`}
              >
                <PencilIcon size={10} />
              </button>
              <button
                type="button"
                className="agent-group-new"
                onClick={() => onNew(agent.id)}
                title={`在${agent.name}中新建对话`}
                aria-label={`在${agent.name}中新建对话`}
              >
                <PlusIcon size={13} />
              </button>
            </div>

            {expanded && (
              <div className="agent-group-body" id={`agent-panel-${agent.id}`}>
                {visible.map((session) => (
                    <div
                      key={session.id}
                      className={`session-row${session.id === activeSessionId ? " active" : ""}${session.pinned ? " pinned" : ""}`}
                    >
                      {editing === session.id ? (
                        <input
                          className="session-rename"
                          value={draft}
                          autoFocus
                          onChange={(e) => setDraft(e.target.value)}
                          onBlur={() => commitRename(session)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") commitRename(session);
                            if (e.key === "Escape") setEditing(null);
                          }}
                        />
                      ) : (
                        <button
                          type="button"
                          className="session-open"
                          onClick={() => {
                            // Clicking a row also makes its agent the active one:
                            // opening a session under a different agent and
                            // leaving the composer on the old agent would send
                            // the next message to the wrong place.
                            if (!isActiveAgent) onPickAgent(agent.id);
                            onOpen(session);
                          }}
                          title={session.title}
                        >
                          {session.title}
                        </button>
                      )}

                      <div className={`session-actions${openActions === session.id ? " is-open" : ""}`}>
                        <button
                          type="button"
                          className="session-menu-trigger"
                          onClick={() => setOpenActions((current) => current === session.id ? null : session.id)}
                          title="对话操作"
                          aria-label={`${session.title}的对话操作`}
                          aria-controls={openActions === session.id ? `session-actions-${session.id}` : undefined}
                          aria-expanded={openActions === session.id}
                        >
                          <MoreIcon />
                        </button>
                        {openActions === session.id && (
                          <div
                            className="session-action-menu"
                            id={`session-actions-${session.id}`}
                            role="group"
                            aria-label={`${session.title}的对话操作`}
                          >
                            {confirming === session.id ? (
                              <div className="session-delete-confirm">
                                <span>删除这条对话？</span>
                                <button
                                  type="button"
                                  className="session-menu-item danger"
                                  onClick={() => {
                                    onDelete(session);
                                    setConfirming(null);
                                    setOpenActions(null);
                                  }}
                                >
                                  确认删除
                                </button>
                                <button
                                  type="button"
                                  className="session-menu-item"
                                  onClick={() => {
                                    setConfirming(null);
                                    setOpenActions(null);
                                  }}
                                >
                                  取消
                                </button>
                              </div>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  className="session-menu-item"
                                  onClick={() => {
                                    setDraft(session.title);
                                    setEditing(session.id);
                                    setOpenActions(null);
                                  }}
                                >
                                  重命名
                                </button>
                                {onPin && (
                                  <button
                                    type="button"
                                    className="session-menu-item"
                                    onClick={() => {
                                      onPin(session);
                                      setOpenActions(null);
                                    }}
                                  >
                                    {session.pinned ? "取消置顶" : "置顶会话"}
                                  </button>
                                )}
                                {onExport && (
                                  <button
                                    type="button"
                                    className="session-menu-item"
                                    onClick={() => {
                                      onExport(session);
                                      setOpenActions(null);
                                    }}
                                  >
                                    导出为 Markdown
                                  </button>
                                )}
                                {onArchive && (
                                  <button
                                    type="button"
                                    className="session-menu-item"
                                    onClick={() => {
                                      onArchive(session);
                                      setOpenActions(null);
                                    }}
                                  >
                                    归档会话
                                  </button>
                                )}
                                <button
                                  type="button"
                                  className="session-menu-item danger"
                                  onClick={() => setConfirming(session.id)}
                                >
                                  删除
                                </button>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                {hidden > 0 && (
                  <button
                    type="button"
                    className="agent-group-more"
                    onClick={() => showMore(agent.id)}
                  >
                    还有 {hidden} 条
                  </button>
                )}
              </div>
            )}
          </div>
        );
      })}
      {editingAgent && (
        <AgentProfileDialog
          name={editingAgent.name}
          avatar={editingAgent.avatar}
          role={AGENT_ROLE_LABELS[editingAgent.id] ?? "Kivo 智能体"}
          onClose={() => {
            setEditingAgent(null);
            window.requestAnimationFrame(() => agentEditTrigger.current?.focus());
          }}
          onSave={(profile) => {
            onSaveAgent(editingAgent.id, profile);
            setEditingAgent(null);
            window.requestAnimationFrame(() => agentEditTrigger.current?.focus());
          }}
        />
      )}
    </div>
  );
}
