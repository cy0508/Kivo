import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
// The Node test tsconfig leaves JSX disabled; Vitest's renderer transform handles TSX.
// @ts-expect-error TS6142: this runtime test intentionally renders a TSX component.
import AgentProfileDialog from "../src/renderer/src/AgentProfileDialog";
import { AGENT_AVATAR_OPTIONS } from "../src/renderer/src/agentProfiles";

describe("agent profile editor", () => {
  it("renders the profile-card preview with editable name and avatar choices", () => {
    const markup = renderToStaticMarkup(createElement(AgentProfileDialog, {
      name: "科研绘图",
      avatar: AGENT_AVATAR_OPTIONS[5].src,
      role: "科研绘图 · 数据可视化",
      onClose: () => {},
      onSave: () => {},
    }));

    expect(markup).toContain("agent-profile-preview");
    expect(markup).toContain("科研绘图 · 数据可视化");
    expect(markup).toContain("aria-label=\"选择头像\"");
    expect(markup.match(/class=\"agent-profile-avatar(?: is-active)?\"/g)).toHaveLength(AGENT_AVATAR_OPTIONS.length);
    expect(markup).toContain("id=\"agent-profile-name\"");
    expect(markup).toContain("保存");
  });
});
