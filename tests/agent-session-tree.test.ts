import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
// The Node test tsconfig leaves JSX disabled; Vitest's renderer transform handles TSX.
// @ts-expect-error TS6142: this runtime test intentionally renders a TSX component.
import AgentSessionTree from "../src/renderer/src/AgentSessionTree";

/**
 * Agent-grouped session tree.
 *
 * Sessions are nested under the agent that owns them. Each agent keeps its own
 * context, so "what was I doing with this agent" is the question that comes up —
 * a flat date list answers a different one and mixes four threads together.
 */

const ROOT = path.resolve(__dirname, "..");
const tree = fs.readFileSync(path.join(ROOT, "src/renderer/src/AgentSessionTree.tsx"), "utf8");
const app = fs.readFileSync(path.join(ROOT, "src/renderer/src/App.tsx"), "utf8");
const css = fs.readFileSync(path.join(ROOT, "src/renderer/src/layout.css"), "utf8");

describe("grouping", () => {
  it("groups sessions by their agent", () => {
    // The whole point: a session belongs to exactly one agent.
    expect(tree).toContain("s.agentId === agent.id");
  });
  it("shows a count per agent", () => {
    expect(tree).toContain("agent-group-count");
  });
  it("keeps an empty agent available without redundant empty-state copy", () => {
    const markup = renderToStaticMarkup(createElement(AgentSessionTree, {
      agents: [{ id: "humanize", name: "自然润色", avatar: "avatar.webp" }],
      sessions: [],
      activeAgentId: "humanize",
      activeSessionId: null,
      query: "",
      onPickAgent: () => {},
      onOpen: () => {},
      onRename: () => {},
      onDelete: () => {},
      onNew: () => {},
      onSaveAgent: () => {},
    }));

    expect(markup).not.toContain("还没有对话");
    expect(markup).toContain("在自然润色中新建对话");
  });

  it("renders the full built-in roster from data", () => {
    const names = ["自然润色", "科研绘图", "资料整理", "日程编排", "灵感发散", "贴心闲聊"];
    const markup = renderToStaticMarkup(createElement(AgentSessionTree, {
      agents: names.map((name, index) => ({ id: `agent-${index}`, name, avatar: "avatar.webp" })),
      sessions: [],
      activeAgentId: "agent-0",
      activeSessionId: null,
      query: "",
      onPickAgent: () => {},
      onOpen: () => {},
      onRename: () => {},
      onDelete: () => {},
      onNew: () => {},
      onSaveAgent: () => {},
    }));

    for (const name of names) expect(markup).toContain(name);
  });
});

describe("agent sidebar sizing", () => {
  it("gives each agent a larger Grokbot-inspired row and avatar", () => {
    const agentSidebar = css.slice(css.lastIndexOf("/* ------------------------------------------------------------ agent sidebar --- */"));
    expect(agentSidebar).toMatch(/\.agent-group-head\s*\{[^}]*min-height:\s*58px/s);
    expect(agentSidebar).toMatch(/\.agent-group-toggle\s*\{[^}]*min-height:\s*56px/s);
    expect(agentSidebar).toMatch(/\.agent-avatar\s*\{[^}]*width:\s*44px;[^}]*height:\s*44px/s);
    expect(agentSidebar).toMatch(/\.agent-group-new\s*\{\s*width:\s*36px;\s*height:\s*36px/s);
  });
});

describe("expansion", () => {
  it("starts with the active agent open and the rest closed", () => {
    // A fresh sidebar showing forty rows across six agents is a wall.
    expect(tree).toContain("[activeAgentId]: true");
  });
  it("a search overrides the fold", () => {
    // A match the user cannot see is not a result.
    expect(tree).toContain("needle ? true :");
  });
  it("hides a group only when a search excluded all of it", () => {
    expect(tree).toContain("needle && matched.length === 0");
  });
  it("exposes the expanded state to assistive technology", () => {
    expect(tree).toContain("aria-expanded");
    expect(tree).toContain("aria-controls");
  });

  it("selects and opens a different agent when its row is clicked", () => {
    const toggleButton = tree.match(/className="agent-group-toggle"[\s\S]*?aria-expanded/);
    expect(toggleButton?.[0]).toMatch(/if \(!isActiveAgent\)[\s\S]*onPickAgent\(agent\.id\)/);
    expect(toggleButton?.[0]).toMatch(/setOpen\([\s\S]*\[agent\.id\]: true/);
  });
});

describe("opening a session from another agent", () => {
  it("switches the active agent too", () => {
    // Opening a session under a different agent while leaving the composer on
    // the old one would send the next message to the wrong place.
    expect(tree).toContain("if (!isActiveAgent) onPickAgent(agent.id)");
  });

  it("ignores history that returns after a newer session selection", () => {
    expect(app).toContain("sessionLoadRequestRef");
    expect(app).toContain("if (sessionLoadRequestRef.current !== requestId) return;");
  });
});

describe("branding", () => {
  it("keeps the Kivo name", () => {
    expect(app).toContain("sidebar-brand-name");
    expect(app).toContain("Kivo");
  });
  it("uses the existing product mark, not a new one", () => {
    expect(app).toContain('src="./icon.png"');
  });
});

describe("sidebar toolbar", () => {
  it("is a single row of cells", () => {
    // PI-Web lays this out as cells sharing one row; separate buttons would drift
    // apart as labels change length.
    expect(css).toContain(".sidebar-cell");
    expect(css).toContain("border-top: 2px solid transparent");
  });
  it("marks the active cell with the accent on its top border", () => {
    expect(css).toContain("border-top-color: var(--ds-accent)");
  });

  it("keeps a visible way to reopen the sidebar after collapsing it", () => {
    expect(app).toContain("className=\"icon-btn topbar-sidebar-toggle\"");
    expect(app).toContain("onClick={() => setSidebarOpen(true)}");
    expect(app).toContain("aria-label=\"展开侧栏\"");
  });
});

describe("agent profiles and compact actions", () => {
  it("shows a front-facing avatar and an edit entry for each agent", () => {
    expect(tree).toContain("agent-avatar-edit");
    expect(tree).toContain("aria-label={`编辑${agent.name}的名称和头像`}");
    expect(tree).toContain("<AgentProfileDialog");
    expect(tree).toContain("onSaveAgent(editingAgent.id, profile)");
  });

  it("keeps session actions behind one labeled icon button", () => {
    expect(tree).toContain("className=\"session-menu-trigger\"");
    expect(tree).toContain("aria-controls={openActions === session.id ? `session-actions-${session.id}` : undefined}");
    expect(tree).toContain("<MoreIcon />");
    expect(tree).toContain("setConfirming(session.id)");
    expect(tree).toContain("重命名");
  });
});

describe("group cap", () => {
  it("caps a group instead of rendering its whole history", () => {
    // One agent with 200 sessions would push the other three off the panel.
    expect(tree).toContain("GROUP_VISIBLE_LIMIT = 6");
    expect(tree).toContain("matched.slice(0, limit)");
  });

  it("reveals more in steps rather than all at once", () => {
    expect(tree).toContain("SHOW_MORE_STEP = 20");
  });

  it("ignores the cap while searching", () => {
    // A match the user cannot see is not a result.
    expect(tree).toMatch(/needle \? Number\.POSITIVE_INFINITY/);
  });

  it("shows how many rows are hidden", () => {
    expect(tree).toContain("还有 {hidden} 条");
  });
});

describe("dead code", () => {
  it("the flat session list is gone", () => {
    // Two implementations of the sidebar would be two things to keep in sync.
    expect(fs.existsSync(path.join(ROOT, "src/renderer/src/SessionList.tsx"))).toBe(false);
  });
});

/**
 * A session created by "+" and then abandoned.
 *
 * The store stamps createdAt and updatedAt with the same instant; only a message
 * or a rename moves the latter. Those rows carried the default title 「新的对话」
 * — the same words as the button that made them — and sat in the list forever.
 * New sessions are written by the first message instead, and this filter clears
 * the files older builds already left behind.
 */
describe("untouched drafts", () => {
  const created = "2026-10-27T10:00:00.000Z";
  const session = (id: string, title: string, updatedAt = created) => ({
    id,
    agentId: "humanize",
    workspace: "",
    title,
    createdAt: created,
    updatedAt,
  });
  // Searching for the default title expands every group, so a row that renders
  // is a row the filter let through.
  const render = (sessions: ReturnType<typeof session>[], activeSessionId: string | null) =>
    renderToStaticMarkup(createElement(AgentSessionTree, {
      agents: [{ id: "humanize", name: "自然润色", avatar: "avatar.webp" }],
      sessions,
      activeAgentId: "humanize",
      activeSessionId,
      query: "新的对话",
      onPickAgent: () => {},
      onOpen: () => {},
      onRename: () => {},
      onDelete: () => {},
      onNew: () => {},
      onSaveAgent: () => {},
    }));

  it("drops a session that never received a message", () => {
    expect(render([session("draft", "新的对话")], null)).not.toContain("新的对话");
  });

  it("keeps the draft that is currently open", () => {
    expect(render([session("draft", "新的对话")], "draft")).toContain("新的对话");
  });

  it("keeps a used session that still carries the default title", () => {
    expect(render([session("used", "新的对话", "2026-10-27T11:00:00.000Z")], null)).toContain("新的对话");
  });
});
